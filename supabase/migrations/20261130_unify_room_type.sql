-- Réduit l'enum room_type à la liste unique de lib/rooms.ts.
-- ATTENTION : irréversible. Toute autre valeur devient 'Partout'.
--
-- À lancer seule AVANT la migration, et conserver le résultat (lignes qui seront modifiées) :
--
--   SELECT 'items' AS table_name, id, default_room::text AS room FROM items
--    WHERE default_room::text NOT IN ('Partout','Parties communes','Cave','Chambre','Couloir','Cuisine','Salle de bains','Salon','Toilettes')
--   UNION ALL
--   SELECT 'inventory', id, room::text FROM inventory
--    WHERE room::text NOT IN ('Partout','Parties communes','Cave','Chambre','Couloir','Cuisine','Salle de bains','Salon','Toilettes')
--   UNION ALL
--   SELECT 'surfaces', id, room::text FROM surfaces
--    WHERE room::text NOT IN ('Partout','Parties communes','Cave','Chambre','Couloir','Cuisine','Salle de bains','Salon','Toilettes');

BEGIN;

CREATE TYPE room_type_unique AS ENUM (
  'Partout', 'Parties communes', 'Cave', 'Chambre', 'Couloir', 'Cuisine', 'Salle de bains', 'Salon', 'Toilettes'
);

ALTER TABLE items ALTER COLUMN default_room TYPE room_type_unique USING (
  CASE WHEN default_room::text = ANY (enum_range(NULL::room_type_unique)::text[])
       THEN default_room::text ELSE 'Partout' END
)::room_type_unique;

ALTER TABLE inventory ALTER COLUMN room TYPE room_type_unique USING (
  CASE WHEN room::text = ANY (enum_range(NULL::room_type_unique)::text[])
       THEN room::text ELSE 'Partout' END
)::room_type_unique;

-- surfaces.room est facultatif : les valeurs vides le restent
ALTER TABLE surfaces ALTER COLUMN room TYPE room_type_unique USING (
  CASE WHEN room IS NULL THEN NULL
       WHEN room::text = ANY (enum_range(NULL::room_type_unique)::text[])
       THEN room::text ELSE 'Partout' END
)::room_type_unique;

-- Sans CASCADE : échoue (et annule tout) si un autre objet utilise encore l'ancien type
DROP TYPE room_type;
ALTER TYPE room_type_unique RENAME TO room_type;

COMMIT;
