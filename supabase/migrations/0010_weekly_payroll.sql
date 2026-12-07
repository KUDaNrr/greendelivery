-- GreenDelivery: salaries are paid weekly. A payroll period is now the Monday of its week
-- (YYYY-MM-DD); old monthly rows (YYYY-MM) stay valid.
alter table public.payrolls drop constraint if exists payrolls_period_check;
alter table public.payrolls add constraint payrolls_period_check
  check (period ~ '^\d{4}-\d{2}(-\d{2})?$');
