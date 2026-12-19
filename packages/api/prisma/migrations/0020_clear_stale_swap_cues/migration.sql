-- Round 4, M: a cue copied across by an exercise swap made before the swap
-- started clearing cues (Round 2, F.2). The known case: Leg Press carrying
-- Hack Squat's "Feet low and narrow for quad emphasis…". Remove that cue from
-- any exercise that is not a hack squat, in programs and in sessions not yet
-- finished. Finished sessions keep what they were logged with.

UPDATE programs p
SET program_data = jsonb_set(
  p.program_data,
  '{weeks}',
  (
    SELECT jsonb_agg(
      jsonb_set(w, '{days}', (
        SELECT jsonb_agg(
          jsonb_set(d, '{exercises}', (
            SELECT coalesce(jsonb_agg(
              CASE
                WHEN ex->>'notes' ILIKE 'Feet low and narrow%' AND ex->>'name' NOT ILIKE '%hack%'
                  THEN ex - 'notes'
                ELSE ex
              END ORDER BY ei
            ), '[]'::jsonb)
            FROM jsonb_array_elements(coalesce(d->'exercises', '[]'::jsonb)) WITH ORDINALITY AS e(ex, ei)
          ))
          ORDER BY di
        )
        FROM jsonb_array_elements(coalesce(w->'days', '[]'::jsonb)) WITH ORDINALITY AS dd(d, di)
      ))
      ORDER BY wi
    )
    FROM jsonb_array_elements(p.program_data->'weeks') WITH ORDINALITY AS ww(w, wi)
  )
)
WHERE p.program_data::text ILIKE '%Feet low and narrow%'
  AND jsonb_typeof(p.program_data->'weeks') = 'array';

UPDATE workouts w
SET exercise_notes = (
  SELECT coalesce(jsonb_object_agg(k, v), '{}'::jsonb)
  FROM jsonb_each(w.exercise_notes) AS n(k, v)
  WHERE NOT (
    v #>> '{}' ILIKE 'Feet low and narrow%'
    AND NOT EXISTS (SELECT 1 FROM exercises e WHERE e.id::text = n.k AND e.name ILIKE '%hack%')
  )
)
WHERE w.completed_at IS NULL
  AND w.exercise_notes::text ILIKE '%Feet low and narrow%';
