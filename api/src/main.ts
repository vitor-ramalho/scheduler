import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { NestExpressApplication } from '@nestjs/platform-express';
import {
  ClassSerializerInterceptor,
  ValidationPipe,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { DatabaseExceptionFilter } from './common/filters/database-exception.filter';
import { DataSource } from 'typeorm';
import { SecurityMiddleware } from './common/middleware/security.middleware';

async function bootstrap() {
  const logger = new Logger('Bootstrap');

  try {
    // Run migrations before starting the app
    logger.log('🔄 Initializing database connection...');
    const dataSource = new DataSource({
      type: 'postgres',
      url: process.env.DATABASE_URL,
      entities: [__dirname + '/**/*.entity{.ts,.js}'],
      migrations: [__dirname + '/migrations/**/*{.ts,.js}'],
      synchronize: false, // NEVER use synchronize in production
      migrationsRun: false, // We'll run migrations manually below
    });

    await dataSource.initialize();
    logger.log('✅ Database connection established');

    logger.log('🔄 Running pending migrations...');
    const migrations = await dataSource.runMigrations();

    if (migrations.length > 0) {
      logger.log(`✅ Executed ${migrations.length} migration(s):`);
      migrations.forEach((migration) => {
        logger.log(`   - ${migration.name}`);
      });
    } else {
      logger.log('✅ No pending migrations');
    }

    await dataSource.destroy();
    logger.log('✅ Migration process completed successfully!');

    const app = await NestFactory.create<NestExpressApplication>(AppModule, {
      rawBody: true,
    });
    // Exactly one reverse proxy (Caddy) in front: req.ip is the real client (rate limits).
    app.set('trust proxy', 1);
    // Security headers + no X-Powered-By (the middleware existed but was never applied).
    app.disable('x-powered-by');
    const security = new SecurityMiddleware();
    app.use(security.use.bind(security));

    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    // Applies @Exclude() so password/refreshToken hashes never leave the API.
    app.useGlobalInterceptors(
      new ClassSerializerInterceptor(app.get(Reflector)),
    );
    app.useGlobalFilters(new DatabaseExceptionFilter());
    app.enableCors();

    // Setup Swagger documentation
    const config = new DocumentBuilder()
      .setTitle('Scheduler SaaS API')
      .setDescription('API documentation for the Scheduler SaaS application')
      .setVersion('1.0')
      .addTag('auth', 'Authentication endpoints')
      .addTag('users', 'User management endpoints')
      .addTag('organizations', 'Organization management endpoints')
      .addTag('health', 'Health check endpoints')
      .addBearerAuth() // Add this line to enable bearer token authentication
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);

    const port = process.env.PORT || 3000;
    await app.listen(port);
    logger.log(`Application is running on: ${await app.getUrl()}`);
    logger.log(
      `Swagger documentation available at: ${await app.getUrl()}/api/docs`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    const stack = error instanceof Error ? error.stack : '';
    logger.error(`Error starting application: ${message}`, stack);
    process.exit(1);
  }
}

void bootstrap();
