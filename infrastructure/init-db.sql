-- Enable btree_gist and vector extensions on default database
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS vector;

-- Create test database and enable extension there as well
SELECT 'CREATE DATABASE fleetops_test_db'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'fleetops_test_db')\gexec

\c fleetops_test_db;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS vector;
