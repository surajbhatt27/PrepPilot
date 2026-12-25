-- CreateTable
CREATE TABLE "task_progress" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "plan_id" UUID NOT NULL,
    "day_index" INTEGER NOT NULL,
    "task_index" INTEGER NOT NULL,
    "completed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_progress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "task_progress_plan_id_day_index_task_index_key" ON "task_progress"("plan_id", "day_index", "task_index");

-- AddForeignKey
ALTER TABLE "task_progress" ADD CONSTRAINT "task_progress_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "prep_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
