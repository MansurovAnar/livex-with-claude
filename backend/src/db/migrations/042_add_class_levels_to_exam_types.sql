-- LV#103: classes that can be registered to exams of this type. Empty = all classes.
-- (041 is used by LV#102.)
ALTER TABLE exam_types
  ADD COLUMN IF NOT EXISTS class_levels SMALLINT[] NOT NULL DEFAULT '{}'
    CHECK (class_levels <@ ARRAY[1,2,3,4,5,6,7,8,9,10,11]::smallint[]);
