import { ErrorCode } from '@/constants/error-code.constant';
import { BadRequestException } from '@nestjs/common';

/** 400 with a machine-readable `errorCode` (defaults to V000, generic validation). */
export class ValidationException extends BadRequestException {
  constructor(errorCode: ErrorCode = ErrorCode.V000, message?: string) {
    super({ errorCode, message });
  }
}
