-- Create App Version Policy Table
CREATE TABLE "wfnews"."app_version_policy"
(
  "platform" varchar(16) NOT NULL,
  "latest_build" integer NOT NULL DEFAULT 0,
  "minimum_build" integer NOT NULL DEFAULT 0,
  "revision_count" decimal(10) NOT NULL DEFAULT 0,
  "create_user" varchar(64) NOT NULL,
  "create_date" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "update_user" varchar(64) NOT NULL,
  "update_date" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "app_version_policy_pk" PRIMARY KEY ("platform"),
  CONSTRAINT "app_version_policy_platform_chk" CHECK ("platform" IN ('ANDROID', 'IOS')),
  CONSTRAINT "app_version_policy_latest_chk" CHECK ("latest_build" >= 0),
  CONSTRAINT "app_version_policy_min_chk" CHECK ("minimum_build" >= 0),
  CONSTRAINT "app_version_policy_bounds_chk" CHECK ("latest_build" = 0 OR "minimum_build" <= "latest_build")
);

/* Table and Column Comments */

COMMENT ON TABLE "wfnews"."app_version_policy"
  IS 'Stores the latest and minimum build number thresholds per mobile platform for app update prompts.';

COMMENT ON COLUMN "wfnews"."app_version_policy"."platform"
  IS 'PLATFORM identifies the mobile operating system (ANDROID or IOS).';

COMMENT ON COLUMN "wfnews"."app_version_policy"."latest_build"
  IS 'LATEST_BUILD is the build number below which the Update Available prompt is shown. 0 disables the prompt.';

COMMENT ON COLUMN "wfnews"."app_version_policy"."minimum_build"
  IS 'MINIMUM_BUILD is the build number below which the Update Required prompt is shown. 0 disables the prompt.';

COMMENT ON COLUMN "wfnews"."app_version_policy"."revision_count"
  IS 'REVISION_COUNT is the number of times that the row of data has been changed. The column is used for optimistic locking via application code.';

COMMENT ON COLUMN "wfnews"."app_version_policy"."create_user"
  IS 'CREATE_USER is an audit column that indicates the user that created the record.';

COMMENT ON COLUMN "wfnews"."app_version_policy"."create_date"
  IS 'CREATE_DATE is the date and time the row of data was created.';

COMMENT ON COLUMN "wfnews"."app_version_policy"."update_user"
  IS 'UPDATE_USER is an audit column that indicates the user that updated the record.';

COMMENT ON COLUMN "wfnews"."app_version_policy"."update_date"
  IS 'UPDATE_DATE is the date and time the row of data was updated.';

/* Grants */

GRANT SELECT, INSERT, UPDATE, DELETE ON "wfnews"."app_version_policy" TO "app_wf1_news_rest_proxy";
GRANT SELECT, INSERT, UPDATE, DELETE ON "wfnews"."app_version_policy" TO "app_wf1_news_custodian";
