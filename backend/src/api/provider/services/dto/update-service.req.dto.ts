import { PartialType } from '@nestjs/mapped-types';
import { CreateServiceReqDto } from './create-service.req.dto';

export class UpdateServiceReqDto extends PartialType(CreateServiceReqDto) {}
