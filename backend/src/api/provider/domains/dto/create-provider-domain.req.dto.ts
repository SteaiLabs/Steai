import { StringField } from '@/common/decorators/field.decorators';

export class CreateProviderDomainReqDto {
  @StringField({ maxLength: 255 })
  readonly host: string;
}
