DO $migration$
DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('public.online_step(jsonb,uuid,double precision)'::regprocedure) INTO definition;
 definition := replace(definition, 'SELECT count(*) INTO humans FROM jsonb_array_elements(snakes) s WHERE NOT (s->>''bot'')::boolean;', 'SELECT count(*) INTO humans FROM jsonb_array_elements(snakes) AS item(value) WHERE NOT (item.value->>''bot'')::boolean;');
 EXECUTE definition;
 SELECT pg_get_functiondef('public.online_sync(text,double precision,boolean,text)'::regprocedure) INTO definition;
 definition := replace(definition, 'jsonb_build_object(''id'',s->>''id'',''name'',s->>''name'',''score'',(s->>''score'')::integer,''kills'',(s->>''kills'')::integer,''bot'',(s->>''bot'')::boolean,''alive'',(s->>''alive'')::boolean) entry', 'jsonb_build_object(''id'',item.value->>''id'',''name'',item.value->>''name'',''score'',(item.value->>''score'')::integer,''kills'',(item.value->>''kills'')::integer,''bot'',(item.value->>''bot'')::boolean,''alive'',(item.value->>''alive'')::boolean) entry');
 definition := replace(definition, 'FROM jsonb_array_elements(st->''snakes'') s ORDER BY (s->>''score'')::integer DESC,(s->>''kills'')::integer DESC,s->>''id'' LIMIT 10', 'FROM jsonb_array_elements(st->''snakes'') AS item(value) ORDER BY (item.value->>''score'')::integer DESC,(item.value->>''kills'')::integer DESC,item.value->>''id'' LIMIT 10');
 EXECUTE definition;
END $migration$;