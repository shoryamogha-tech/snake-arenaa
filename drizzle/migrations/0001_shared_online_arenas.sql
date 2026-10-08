CREATE TABLE public.online_arenas (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 state jsonb NOT NULL DEFAULT '{"snakes":[],"food":[]}',
 tick_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.online_arenas TO service_role;
ALTER TABLE public.online_arenas ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.online_sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 room_id uuid NOT NULL REFERENCES public.online_arenas(id) ON DELETE CASCADE,
 token_hash text NOT NULL UNIQUE,
 name text NOT NULL DEFAULT 'Player',
 color text NOT NULL DEFAULT '#22c55e',
 heading double precision NOT NULL DEFAULT 0,
 boosting boolean NOT NULL DEFAULT false,
 seen_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.online_sessions TO service_role;
ALTER TABLE public.online_sessions ENABLE ROW LEVEL SECURITY;
CREATE INDEX online_sessions_room ON public.online_sessions(room_id, seen_at);

CREATE FUNCTION public.online_spawn(_id text, _name text, _color text, _bot boolean, _snakes jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE x double precision; y double precision; a double precision; seg jsonb; tries integer; safe boolean; other jsonb; p jsonb;
BEGIN
 FOR tries IN 1..30 LOOP
  a := random()*2*pi(); x := cos(a)*sqrt(random())*1400; y := sin(a)*sqrt(random())*1400;
  safe := true;
  FOR other IN SELECT value FROM jsonb_array_elements(_snakes) LOOP
   IF (other->>'alive')::boolean THEN
    FOR p IN SELECT value FROM jsonb_array_elements(other->'segments') LOOP
     IF power(x-(p->>0)::double precision,2)+power(y-(p->>1)::double precision,2)<power(150,2) THEN safe:=false; EXIT; END IF;
    END LOOP;
   END IF;
   EXIT WHEN NOT safe;
  END LOOP;
  EXIT WHEN safe;
 END LOOP;
 SELECT jsonb_agg(jsonb_build_array(x-cos(a)*g*6.5,y-sin(a)*g*6.5) ORDER BY g) INTO seg FROM generate_series(0,29) g;
 RETURN jsonb_build_object('id',_id,'name',_name,'color',_color,'bot',_bot,'alive',true,'x',x,'y',y,'angle',a,'score',0,'kills',0,'shield',3,'segments',seg);
END $$;
REVOKE ALL ON FUNCTION public.online_spawn(text,text,text,boolean,jsonb) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.online_food() RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE a double precision := random()*2*pi(); r double precision := sqrt(random())*1720; roll double precision := random();
BEGIN
 RETURN jsonb_build_object('x',cos(a)*r,'y',sin(a)*r,'kind',CASE WHEN roll<0.7 THEN 'iceCream' WHEN roll<0.95 THEN 'burger' ELSE 'pizza' END,'value',CASE WHEN roll<0.7 THEN 1 WHEN roll<0.95 THEN 5 ELSE 15 END);
END $$;
REVOKE ALL ON FUNCTION public.online_food() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.online_step(_state jsonb, _room uuid, _dt double precision)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE snakes jsonb := '[]'; moved jsonb := '[]'; final_snakes jsonb := '[]'; foods jsonb := _state->'food'; next_food jsonb; s jsonb; other jsonb; f jsonb; point jsonb; sess record;
 x double precision; y double precision; a double precision; target double precision; diff double precision; speed double precision; score integer; shield double precision; seg jsonb; len integer; i integer; j integer; humans integer; need integer; nearest double precision; d double precision; killer text; dead boolean;
BEGIN
 FOR s IN SELECT value FROM jsonb_array_elements(_state->'snakes') LOOP
  IF (s->>'bot')::boolean OR EXISTS(SELECT 1 FROM online_sessions WHERE room_id=_room AND id::text=s->>'id' AND seen_at>clock_timestamp()-interval '15 seconds') THEN
   snakes:=snakes||jsonb_build_array(s);
  END IF;
 END LOOP;
 SELECT count(*) INTO humans FROM jsonb_array_elements(snakes) s WHERE NOT (s->>'bot')::boolean;
 need:=greatest(0,10-humans);
 moved:='[]'; i:=0;
 FOR s IN SELECT value FROM jsonb_array_elements(snakes) LOOP
  IF (s->>'bot')::boolean THEN
   IF i>=need THEN CONTINUE; END IF;
   i:=i+1;
   IF NOT (s->>'alive')::boolean THEN s:=online_spawn(s->>'id',s->>'name',s->>'color',true,snakes); END IF;
  END IF;
  moved:=moved||jsonb_build_array(s);
 END LOOP;
 snakes:=moved;
 WHILE i<need LOOP
  i:=i+1;
  snakes:=snakes||jsonb_build_array(online_spawn('bot-'||gen_random_uuid()::text,'Arena Bot '||i,(ARRAY['#22d3ee','#fbbf24','#f472b6','#a3e635','#fb7185','#c084fc','#38bdf8','#fb923c','#34d399','#e879f9'])[i],true,snakes));
 END LOOP;
 moved:='[]';
 FOR s IN SELECT value FROM jsonb_array_elements(snakes) LOOP
  IF NOT (s->>'alive')::boolean THEN moved:=moved||jsonb_build_array(s); CONTINUE; END IF;
  x:=(s->>'x')::double precision; y:=(s->>'y')::double precision; a:=(s->>'angle')::double precision; score:=(s->>'score')::integer;
  shield:=greatest(0,(s->>'shield')::double precision-_dt); target:=a; speed:=130;
  IF (s->>'bot')::boolean THEN
   nearest:=1e20;
   FOR f IN SELECT value FROM jsonb_array_elements(foods) LOOP
    d:=power(x-(f->>'x')::double precision,2)+power(y-(f->>'y')::double precision,2);
    IF d<nearest THEN nearest:=d; target:=atan2((f->>'y')::double precision-y,(f->>'x')::double precision-x); END IF;
   END LOOP;
   IF x*x+y*y>power(1580,2) THEN target:=atan2(-y,-x); END IF;
  ELSE
   SELECT * INTO sess FROM online_sessions WHERE id::text=s->>'id' AND room_id=_room;
   target:=sess.heading; IF sess.boosting AND score>0 THEN speed:=210; END IF;
  END IF;
  diff:=atan2(sin(target-a),cos(target-a)); a:=a+greatest(-_dt*CASE WHEN (s->>'bot')::boolean THEN 1.8 ELSE 5 END,least(_dt*CASE WHEN (s->>'bot')::boolean THEN 1.8 ELSE 5 END,diff));
  x:=x+cos(a)*speed*_dt; y:=y+sin(a)*speed*_dt;
  next_food:='[]';
  FOR f IN SELECT value FROM jsonb_array_elements(foods) LOOP
   IF power(x-(f->>'x')::double precision,2)+power(y-(f->>'y')::double precision,2)<power(20,2) THEN score:=score+(f->>'value')::integer; f:=online_food(); END IF;
   next_food:=next_food||jsonb_build_array(f);
  END LOOP;
  foods:=next_food;
  len:=least(100,30+score/3);
  SELECT jsonb_agg(value ORDER BY ord) INTO seg FROM jsonb_array_elements(s->'segments') WITH ORDINALITY t(value,ord) WHERE ord<len;
  seg:=jsonb_build_array(jsonb_build_array(x,y))||coalesce(seg,'[]');
  moved:=moved||jsonb_build_array(s||jsonb_build_object('x',x,'y',y,'angle',a,'score',score,'shield',shield,'segments',seg));
 END LOOP;
 FOR s IN SELECT value FROM jsonb_array_elements(moved) LOOP
  IF NOT (s->>'alive')::boolean THEN final_snakes:=final_snakes||jsonb_build_array(s); CONTINUE; END IF;
  x:=(s->>'x')::double precision; y:=(s->>'y')::double precision; dead:=x*x+y*y>power(1780,2); killer:=NULL;
  IF (s->>'shield')::double precision<=0 THEN
   FOR other IN SELECT value FROM jsonb_array_elements(moved) LOOP
    IF other->>'id'=s->>'id' OR NOT (other->>'alive')::boolean OR (other->>'shield')::double precision>0 THEN CONTINUE; END IF;
    j:=0;
    FOR point IN SELECT value FROM jsonb_array_elements(other->'segments') LOOP
     j:=j+1;
     IF j<5 OR j%2=0 THEN CONTINUE; END IF;
     IF power(x-(point->>0)::double precision,2)+power(y-(point->>1)::double precision,2)<power(19,2) THEN dead:=true; killer:=other->>'id'; EXIT; END IF;
    END LOOP;
    EXIT WHEN killer IS NOT NULL;
   END LOOP;
  END IF;
  IF dead THEN s:=s||jsonb_build_object('alive',false,'killedBy',killer); END IF;
  final_snakes:=final_snakes||jsonb_build_array(s);
 END LOOP;
 moved:='[]';
 FOR s IN SELECT value FROM jsonb_array_elements(final_snakes) LOOP
  SELECT count(*) INTO i FROM jsonb_array_elements(final_snakes) k WHERE k->>'killedBy'=s->>'id' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(snakes) old WHERE old->>'id'=k->>'id' AND NOT (old->>'alive')::boolean);
  moved:=moved||jsonb_build_array(s||jsonb_build_object('kills',(s->>'kills')::integer+i));
 END LOOP;
 RETURN jsonb_build_object('snakes',moved,'food',foods);
END $$;
REVOKE ALL ON FUNCTION public.online_step(jsonb,uuid,double precision) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.online_join(_name text, _color text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE rid uuid; pid uuid; token text; st jsonb; s jsonb; food jsonb := '[]'; i integer;
BEGIN
 IF length(trim(_name)) NOT BETWEEN 1 AND 16 OR _color !~ '^#[0-9a-fA-F]{6}$' THEN RAISE EXCEPTION 'Invalid player details'; END IF;
 PERFORM pg_advisory_xact_lock(76251048);
 SELECT a.id INTO rid FROM online_arenas a WHERE a.tick_at>clock_timestamp()-interval '30 seconds' AND (SELECT count(*) FROM online_sessions p WHERE p.room_id=a.id AND p.seen_at>clock_timestamp()-interval '15 seconds')<12 ORDER BY a.created_at LIMIT 1 FOR UPDATE;
 IF rid IS NULL THEN
  FOR i IN 1..160 LOOP food:=food||jsonb_build_array(online_food()); END LOOP;
  INSERT INTO online_arenas(state) VALUES(jsonb_build_object('snakes','[]'::jsonb,'food',food)) RETURNING id INTO rid;
 END IF;
 token:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 INSERT INTO online_sessions(room_id,token_hash,name,color) VALUES(rid,md5(token),trim(_name),_color) RETURNING id INTO pid;
 SELECT state INTO st FROM online_arenas WHERE id=rid;
 s:=online_spawn(pid::text,trim(_name),_color,false,st->'snakes');
 st:=st||jsonb_build_object('snakes',(st->'snakes')||jsonb_build_array(s));
 UPDATE online_arenas SET state=st WHERE id=rid;
 RETURN jsonb_build_object('token',token,'playerId',pid,'roomId',rid,'state',st,'serverTime',extract(epoch FROM clock_timestamp())*1000);
END $$;
REVOKE ALL ON FUNCTION public.online_join(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.online_join(text,text) TO anon, authenticated;

CREATE FUNCTION public.online_sync(_token text, _heading double precision, _boost boolean, _action text DEFAULT 'poll') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE sess online_sessions%ROWTYPE; arena online_arenas%ROWTYPE; st jsonb; s jsonb; next_snakes jsonb; steps integer; i integer; now_at timestamptz := clock_timestamp(); board jsonb;
BEGIN
 IF length(_token)<>64 OR _heading IS NULL OR _heading NOT BETWEEN -10000 AND 10000 OR _action NOT IN ('poll','respawn','leave') THEN RAISE EXCEPTION 'Invalid input'; END IF;
 SELECT * INTO sess FROM online_sessions WHERE token_hash=md5(_token);
 IF NOT FOUND THEN RAISE EXCEPTION 'Session expired'; END IF;
 SELECT * INTO arena FROM online_arenas WHERE id=sess.room_id FOR UPDATE;
 IF _action='leave' THEN
  DELETE FROM online_sessions WHERE id=sess.id;
  SELECT coalesce(jsonb_agg(value),'[]') INTO next_snakes FROM jsonb_array_elements(arena.state->'snakes') WHERE value->>'id'<>sess.id::text;
  UPDATE online_arenas SET state=state||jsonb_build_object('snakes',next_snakes) WHERE id=arena.id;
  RETURN jsonb_build_object('left',true);
 END IF;
 UPDATE online_sessions SET heading=_heading,boosting=coalesce(_boost,false),seen_at=now_at WHERE id=sess.id;
 st:=arena.state;
 steps:=least(5,greatest(0,floor(extract(epoch FROM (now_at-arena.tick_at))/0.05)::integer));
 IF steps>0 THEN
  FOR i IN 1..steps LOOP st:=online_step(st,arena.id,0.05); END LOOP;
 END IF;
 IF _action='respawn' THEN
  next_snakes:='[]';
  FOR s IN SELECT value FROM jsonb_array_elements(st->'snakes') LOOP
   IF s->>'id'=sess.id::text AND NOT (s->>'alive')::boolean THEN s:=online_spawn(sess.id::text,sess.name,sess.color,false,st->'snakes'); END IF;
   next_snakes:=next_snakes||jsonb_build_array(s);
  END LOOP;
  st:=st||jsonb_build_object('snakes',next_snakes);
 END IF;
 UPDATE online_arenas SET state=st,tick_at=CASE WHEN steps>0 THEN now_at ELSE tick_at END WHERE id=arena.id;
 SELECT coalesce(jsonb_agg(entry),'[]') INTO board FROM (
  SELECT jsonb_build_object('id',s->>'id','name',s->>'name','score',(s->>'score')::integer,'kills',(s->>'kills')::integer,'bot',(s->>'bot')::boolean,'alive',(s->>'alive')::boolean) entry
  FROM jsonb_array_elements(st->'snakes') s ORDER BY (s->>'score')::integer DESC,(s->>'kills')::integer DESC,s->>'id' LIMIT 10
 ) t;
 RETURN jsonb_build_object('state',st,'leaderboard',board,'playerId',sess.id,'roomId',arena.id,'serverTime',extract(epoch FROM now_at)*1000);
END $$;
REVOKE ALL ON FUNCTION public.online_sync(text,double precision,boolean,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.online_sync(text,double precision,boolean,text) TO anon, authenticated;