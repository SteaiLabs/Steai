import { PageOptionsDto } from '@/common/dto/offset-pagination/page-options.dto';
import { OffsetPaginatedDto } from '@/common/dto/offset-pagination/paginated.dto';
import { Uuid } from '@/common/types/common.type';
import { paginate } from '@/utils/offset-pagination';
import {
  assertSafeProviderUrl,
  normalizeProviderHost,
  ProviderUrlError,
} from '@/utils/provider-url';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { plainToInstance } from 'class-transformer';
import crypto from 'node:crypto';
import { QueryFailedError, Repository } from 'typeorm';

import type { AllConfigType } from '@/config/config.type';
import {
  ProviderDomainEntity,
  ProviderDomainStatus,
} from '../entities/provider-domain.entity';
import { ServiceEntity } from '../entities/service.entity';
import { CreateProviderDomainReqDto } from './dto/create-provider-domain.req.dto';
import { ProviderDomainResDto } from './dto/provider-domain.res.dto';

const VERIFICATION_PATH = '/.well-known/steai-verification.txt';
const VERIFICATION_MAX_BYTES = 4 * 1024;
const VERIFICATION_TIMEOUT_MS = 5_000;

@Injectable()
export class ProviderDomainService {
  constructor(
    @InjectRepository(ProviderDomainEntity)
    private readonly domainRepository: Repository<ProviderDomainEntity>,
    private readonly configService: ConfigService<AllConfigType>,
  ) {}

  async create(
    userId: Uuid,
    reqDto: CreateProviderDomainReqDto,
  ): Promise<ProviderDomainResDto> {
    let host: string;
    try {
      host = normalizeProviderHost(reqDto.host);
    } catch (error) {
      throw new BadRequestException(errorMessage(error));
    }

    const domain = this.domainRepository.create({
      userId,
      host,
      verificationToken: crypto.randomBytes(32).toString('hex'),
      status: ProviderDomainStatus.PENDING,
      createdBy: userId,
      updatedBy: userId,
    });

    try {
      await this.domainRepository.save(domain);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('This domain is already verified');
      }
      throw error;
    }

    return this.toResponse(domain);
  }

  async findMany(
    userId: Uuid,
    reqDto: PageOptionsDto,
  ): Promise<OffsetPaginatedDto<ProviderDomainResDto>> {
    const query = this.domainRepository
      .createQueryBuilder('domain')
      .where('domain.userId = :userId', { userId })
      .orderBy('domain.createdAt', 'DESC');
    const [domains, metaDto] = await paginate(query, reqDto, {
      skipCount: false,
      takeAll: false,
    });

    return new OffsetPaginatedDto(
      domains.map((domain) => this.toResponse(domain)),
      metaDto,
    );
  }

  async remove(userId: Uuid, id: Uuid): Promise<void> {
    await this.domainRepository.manager.transaction(async (manager) => {
      const domain = await manager.findOne(ProviderDomainEntity, {
        where: { id, userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!domain) throw new NotFoundException('Provider domain not found');
      if (domain.status === ProviderDomainStatus.VERIFIED) {
        const services = await manager.find(ServiceEntity, {
          where: { userId },
          select: { slug: true, endpointUrl: true },
          order: { slug: 'ASC' },
        });
        const slugs = services
          .filter(
            ({ endpointUrl }) =>
              normalizeProviderHost(new URL(endpointUrl).host) === domain.host,
          )
          .map(({ slug }) => slug);
        if (slugs.length)
          throw new ConflictException(
            `Domain is used by services: ${slugs.join(', ')}. Delete them or change their endpoint first.`,
          );
      }
      await manager.delete(ProviderDomainEntity, { id, userId });
    });
  }

  async verify(userId: Uuid, id: Uuid): Promise<ProviderDomainResDto> {
    const domain = await this.domainRepository.findOne({
      where: { id, userId },
    });

    if (!domain) {
      throw new NotFoundException('Provider domain not found');
    }

    const allowInsecureLocalhost = this.isInsecureLocalhostEnabled();
    const scheme =
      allowInsecureLocalhost && isLocalhostHost(domain.host) ? 'http' : 'https';
    const verificationUrl = `${scheme}://${domain.host}${VERIFICATION_PATH}`;
    const checkedAt = new Date();
    domain.updatedBy = userId;

    try {
      await assertSafeProviderUrl(verificationUrl, {
        allowInsecureLocalhost,
      });
      const response = await fetch(verificationUrl, {
        redirect: 'manual',
        signal: AbortSignal.timeout(VERIFICATION_TIMEOUT_MS),
      });

      if (response.status >= 300 && response.status < 400) {
        throw new ProviderUrlError('Verification endpoint must not redirect');
      }

      if (!response.ok) {
        throw new ProviderUrlError(
          `Verification endpoint returned HTTP ${response.status}`,
        );
      }

      const content = await readResponseBody(response);
      const expected = `steai-verification=${domain.verificationToken}`;
      if (!content.split(/\r?\n/).some((line) => line.trim() === expected)) {
        throw new ProviderUrlError('Verification token did not match');
      }

      domain.status = ProviderDomainStatus.VERIFIED;
      domain.verifiedAt = checkedAt;
      domain.lastCheckedAt = checkedAt;
      domain.lastError = null;
      await this.updateVerification(domain);
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      domain.status = ProviderDomainStatus.FAILED;
      domain.lastCheckedAt = checkedAt;
      domain.lastError = errorMessage(error).slice(0, 500);
      await this.updateVerification(domain);
      throw new BadRequestException(domain.lastError);
    }

    return this.toResponse(domain);
  }

  // Verification performs network I/O. Do not let a late result reinsert a
  // domain that its owner removed while the well-known file was being read.
  private async updateVerification(
    domain: ProviderDomainEntity,
  ): Promise<void> {
    const {
      id,
      userId,
      status,
      verifiedAt,
      lastCheckedAt,
      lastError,
      updatedBy,
    } = domain;
    const result = await this.domainRepository.update(
      { id, userId },
      {
        status,
        verifiedAt,
        lastCheckedAt,
        lastError,
        updatedBy,
      },
    );
    if (!result.affected)
      throw new NotFoundException('Provider domain not found');
  }

  private toResponse(domain: ProviderDomainEntity): ProviderDomainResDto {
    const scheme =
      this.isInsecureLocalhostEnabled() && isLocalhostHost(domain.host)
        ? 'http'
        : 'https';

    return plainToInstance(ProviderDomainResDto, {
      id: domain.id,
      userId: domain.userId,
      host: domain.host,
      verificationUrl: `${scheme}://${domain.host}${VERIFICATION_PATH}`,
      verificationContent: `steai-verification=${domain.verificationToken}`,
      status: domain.status,
      verifiedAt: domain.verifiedAt,
      lastCheckedAt: domain.lastCheckedAt,
      lastError: domain.lastError,
    });
  }

  private isInsecureLocalhostEnabled(): boolean {
    return (
      this.configService.get('x402.allowInsecureProviderUrls', {
        infer: true,
      }) === true
    );
  }
}

async function readResponseBody(response: Response): Promise<string> {
  if (!response.body) {
    return '';
  }

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > VERIFICATION_MAX_BYTES) {
        await reader.cancel();
        throw new ProviderUrlError('Verification response is too large');
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks).toString('utf8');
}

function isLocalhostHost(host: string): boolean {
  return host === 'localhost' || host.startsWith('localhost:');
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError && error.driverError?.code === '23505'
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Provider domain verification failed';
}
