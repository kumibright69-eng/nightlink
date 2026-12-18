CREATE TABLE nl_cutover (
  name text PRIMARY KEY,
  completed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE nl_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identity_id uuid UNIQUE,
  email text NOT NULL UNIQUE CHECK (email = lower(trim(email))),
  access text NOT NULL DEFAULT 'unpaid' CHECK (access IN ('unpaid', 'paid', 'legacy')),
  suspended boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE nl_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES nl_members(id),
  reference text NOT NULL UNIQUE CHECK (reference ~ '^[A-Z0-9]{6,40}$'),
  amount_minor integer NOT NULL DEFAULT 10000 CHECK (amount_minor = 10000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES nl_members(id)
);
CREATE UNIQUE INDEX nl_one_open_payment ON nl_payments (member_id) WHERE status IN ('pending', 'approved');
CREATE INDEX nl_payment_queue ON nl_payments (status, created_at DESC);

CREATE TABLE nl_profiles (
  member_id uuid PRIMARY KEY REFERENCES nl_members(id),
  username text NOT NULL,
  age integer NOT NULL CHECK (age BETWEEN 18 AND 120),
  city text NOT NULL,
  bio text NOT NULL DEFAULT '',
  is_private boolean NOT NULL DEFAULT true,
  avatar_key uuid,
  legacy_avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX nl_profiles_username ON nl_profiles (lower(username));
CREATE INDEX nl_profiles_city ON nl_profiles (city, created_at DESC);
CREATE UNIQUE INDEX nl_profiles_avatar ON nl_profiles (avatar_key) WHERE avatar_key IS NOT NULL;

CREATE TABLE nl_likes (
  sender_id uuid NOT NULL REFERENCES nl_profiles(member_id),
  receiver_id uuid NOT NULL REFERENCES nl_profiles(member_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (sender_id, receiver_id), CHECK (sender_id <> receiver_id)
);

CREATE TABLE nl_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_one uuid NOT NULL REFERENCES nl_profiles(member_id),
  user_two uuid NOT NULL REFERENCES nl_profiles(member_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_one, user_two), CHECK (user_one < user_two)
);
CREATE INDEX nl_matches_user_two ON nl_matches (user_two);

CREATE TABLE nl_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES nl_matches(id),
  sender_id uuid NOT NULL REFERENCES nl_profiles(member_id),
  content text NOT NULL CHECK (length(trim(content)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX nl_messages_match ON nl_messages (match_id, created_at DESC);

CREATE TABLE nl_blocks (
  blocker_id uuid NOT NULL REFERENCES nl_profiles(member_id),
  blocked_id uuid NOT NULL REFERENCES nl_profiles(member_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id), CHECK (blocker_id <> blocked_id)
);

CREATE TABLE nl_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES nl_profiles(member_id),
  reported_id uuid NOT NULL REFERENCES nl_profiles(member_id),
  reason text NOT NULL,
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  reviewed_by uuid REFERENCES nl_members(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (reporter_id <> reported_id)
);
CREATE INDEX nl_reports_queue ON nl_reports (status, created_at DESC);
