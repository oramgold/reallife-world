-- Bootstrap the roles supplied by a hosted Supabase installation in our local vanilla DB.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
CREATE ROLE authenticator LOGIN NOINHERIT;
CREATE ROLE supabase_auth_admin LOGIN;
CREATE ROLE supabase_storage_admin LOGIN BYPASSRLS;
GRANT anon,authenticated,service_role TO authenticator,supabase_storage_admin;
CREATE SCHEMA auth AUTHORIZATION supabase_auth_admin;
CREATE SCHEMA storage AUTHORIZATION supabase_storage_admin;
GRANT CREATE ON DATABASE reallife TO supabase_storage_admin;
ALTER ROLE supabase_auth_admin SET search_path TO auth,public;
ALTER ROLE supabase_storage_admin SET search_path TO storage,public;
GRANT USAGE ON SCHEMA auth,storage TO anon,authenticated,service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_storage_admin IN SCHEMA storage
    GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_storage_admin IN SCHEMA storage
    GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO authenticated;
