#!/bin/sh
set -eu

psql --username "$POSTGRES_USER" --dbname postgres \
  --set=web_password="$WEB_DB_PASSWORD" \
  --set=tickets_password="$TICKETS_DB_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE nexo_web LOGIN PASSWORD %L', :'web_password') \gexec
SELECT format('CREATE ROLE nexo_tickets LOGIN PASSWORD %L', :'tickets_password') \gexec
CREATE DATABASE nexo_atendimento OWNER nexo_web;
CREATE DATABASE nexo_chamados OWNER nexo_tickets;
REVOKE CONNECT ON DATABASE nexo_atendimento FROM PUBLIC;
REVOKE CONNECT ON DATABASE nexo_chamados FROM PUBLIC;
GRANT CONNECT ON DATABASE nexo_atendimento TO nexo_web;
GRANT CONNECT ON DATABASE nexo_chamados TO nexo_tickets;
SQL
