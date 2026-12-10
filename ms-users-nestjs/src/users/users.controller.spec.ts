import 'reflect-metadata';
import { AuthController } from '../auth/auth.controller.js';
import { IS_PUBLIC_KEY } from '../auth/decorators/public/public.decorator.js';
import { ROLES_KEY } from '../auth/decorators/roles/roles.decorator.js';
import { UsersController } from './users.controller.js';

describe('User creation authorization', () => {
  it('requires ADMIN on direct and account registration routes', () => {
    expect(Reflect.getMetadata(ROLES_KEY, UsersController.prototype.create)).toEqual(['ADMIN']);
    expect(Reflect.getMetadata(ROLES_KEY, UsersController.prototype.register)).toEqual(['ADMIN']);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, UsersController.prototype.register)).not.toBe(true);
    expect(Reflect.getMetadata(ROLES_KEY, AuthController.prototype.registerGoogle)).toEqual(['ADMIN']);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, AuthController.prototype.registerGoogle)).not.toBe(true);
  });
});
