import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCourts1798147501242 implements MigrationInterface {
  name = 'CreateCourts1798147501242';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."courts_sport_enum" AS ENUM('FOOTBALL', 'BADMINTON', 'TENNIS', 'PICKLEBALL')`,
    );
    await queryRunner.query(
      `CREATE TABLE "courts" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "owner_id" uuid NOT NULL, "name" character varying NOT NULL, "sport" "public"."courts_sport_enum" NOT NULL, "district" character varying NOT NULL, "address" character varying NOT NULL, "price_per_hour" integer NOT NULL, "open_time" TIME NOT NULL, "close_time" TIME NOT NULL, "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "courts_valid_opening_hours" CHECK ("close_time" > "open_time"), CONSTRAINT "courts_positive_price" CHECK ("price_per_hour" > 0), CONSTRAINT "PK_948a5d356c3083f3237ecbf9897" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "courts" ADD CONSTRAINT "FK_85eb9470991d846f73642934ce7" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "courts" DROP CONSTRAINT "FK_85eb9470991d846f73642934ce7"`,
    );
    await queryRunner.query(`DROP TABLE "courts"`);
    await queryRunner.query(`DROP TYPE "public"."courts_sport_enum"`);
  }
}
