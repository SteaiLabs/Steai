import 'reflect-metadata';

import validateConfig from '@/utils/validate-config';
import { IsNumber, IsString } from 'class-validator';

class DatabaseEnv {
  @IsString()
  DATABASE_HOST: string;

  @IsNumber()
  DATABASE_PORT: number;
}

describe('validateConfig', () => {
  beforeAll(() => jest.spyOn(console, 'error').mockImplementation());
  afterAll(() => jest.restoreAllMocks());

  it('returns the typed values when every constraint passes', () => {
    expect(
      validateConfig(
        { DATABASE_HOST: 'localhost', DATABASE_PORT: 5432 },
        DatabaseEnv,
      ),
    ).toEqual({ DATABASE_HOST: 'localhost', DATABASE_PORT: 5432 });
  });

  it.each([
    ['is missing', { DATABASE_HOST: 'localhost' }],
    [
      'has the wrong type',
      { DATABASE_HOST: 'localhost', DATABASE_PORT: 'not-a-number' },
    ],
  ])('names the variable that %s', (_case, env) => {
    expect(() => validateConfig(env, DatabaseEnv)).toThrow(
      /Error in DATABASE_PORT:/,
    );
  });
});
