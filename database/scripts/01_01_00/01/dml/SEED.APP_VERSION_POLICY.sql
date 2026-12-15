/* Seed Default Rows */
INSERT INTO "wfnews"."app_version_policy" (
  "platform",
  "latest_build",
  "minimum_build",
  "revision_count",
  "create_user",
  "create_date",
  "update_user",
  "update_date"
) VALUES
  ('ANDROID', 0, 0, 0, 'app_wf1_news', CURRENT_TIMESTAMP, 'app_wf1_news', CURRENT_TIMESTAMP),
  ('IOS',     0, 0, 0, 'app_wf1_news', CURRENT_TIMESTAMP, 'app_wf1_news', CURRENT_TIMESTAMP)
ON CONFLICT ("platform") DO NOTHING;
