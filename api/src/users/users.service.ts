import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from './entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { GetUser } from '../common/decorators/get-user.decorator';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
  ) {}

  findAll(@GetUser('organizationId') organizationId: string) {
    return this.usersRepository.find({ where: { organizationId } });
  }

  async findOne(id: string, @GetUser('organizationId') organizationId: string) {
    const user = await this.usersRepository.findOne({
      where: { id, organizationId },
    });
    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }
    return user;
  }

  async create(
    createUserDto: CreateUserDto,
    @GetUser('organizationId') organizationId: string,
  ) {
    const user = this.usersRepository.create({
      ...createUserDto,
      password: await bcrypt.hash(createUserDto.password, 10),
      organizationId,
    });
    return this.usersRepository.save(user);
  }

  async update(
    id: string,
    updateUserDto: UpdateUserDto,
    @GetUser('organizationId') organizationId: string,
  ) {
    const user = await this.findOne(id, organizationId);
    Object.assign(user, updateUserDto);
    if (updateUserDto.password) {
      user.password = await bcrypt.hash(updateUserDto.password, 10);
    }
    return this.usersRepository.save(user);
  }

  async remove(id: string, @GetUser('organizationId') organizationId: string) {
    const user = await this.findOne(id, organizationId);
    await this.usersRepository.remove(user);
  }
}
