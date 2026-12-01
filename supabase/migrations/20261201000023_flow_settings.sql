-- =====================================================================
-- 0023 FLOW SETTINGS (answers from the boss via Earvin, 2026-12-01)
--  - "Small order" for the pay-first rule = below PHP 5,000.
--  - Orders before 12:00 noon are delivered the SAME day (lead days 0);
--    after 12:00 the earliest delivery is the next day.
-- Both stay editable in Settings -> General.
-- =====================================================================
update app.app_settings set value = '5000' where key = 'prepaid_verify_below';
update app.app_settings set value = '0' where key = 'order_lead_days';
