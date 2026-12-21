"""Isolated PostgreSQL fixtures only: no app accounts, production connections or provider work."""
import json, os, subprocess, tempfile
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
SQL_DIR = ROOT / '.lovable/reviews/dashboard-nano'
work = Path(tempfile.mkdtemp(prefix='dashboard-nano-qa-', dir='/tmp'))
os.chown(work, 1000, 1000)
def local_user():
    os.setgid(1000)
    os.setuid(1000)
def run(args, **kwargs):
    result = subprocess.run(args, capture_output=True, text=True, **kwargs)
    if result.returncode:
        raise RuntimeError(result.stderr)
    return result.stdout.strip()
run(['initdb', '-D', str(work/'data'), '-A', 'trust', '--no-locale', '-U', 'postgres'], preexec_fn=local_user)
run(['pg_ctl', '-D', str(work/'data'), '-l', str(work/'log'), '-o', f'-k {work} -p 55443 -h ""', '-w', 'start'], preexec_fn=local_user)
BASE = ['psql', '-h', str(work), '-p', '55443', '-U', 'postgres', '-d', 'postgres', '-X', '-v', 'ON_ERROR_STOP=1']
def sql(text): return run(BASE + ['-qAt', '-c', text])
def load(path): return run(BASE + ['-q', '-f', str(path)])
def summary(): return json.loads(sql("SELECT admin_dashboard_summary('2026-11-24T00:00:00+06:00')"))
try:
    sql("""CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
    CREATE FUNCTION has_any_role(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT current_setting('qa.allowed',true) IS DISTINCT FROM 'false' $$;
    CREATE TABLE orders(status text,total numeric,created_at timestamptz,is_flagged boolean,is_deleted boolean);
    CREATE TABLE products(is_active boolean,is_featured boolean);
    CREATE TABLE customers(is_deleted boolean,created_at timestamptz,is_blocked boolean);
    INSERT INTO orders VALUES
      ('pending',100,'2026-11-24T00:00:00+06:00',true,false),
      ('confirmed',200,'2026-11-24T01:00:00+06:00',false,false),
      ('delivered',300,'2026-11-24T02:00:00+06:00',false,false),
      ('shipped',400,'2026-11-23T23:59:59+06:00',false,false),
      ('returned',50,'2026-11-23T12:00:00+06:00',false,false),
      ('abandoned',20,'2026-11-24T03:00:00+06:00',false,false),
      ('delivered',900,'2026-11-24T03:00:00+06:00',true,true);
    INSERT INTO products VALUES(true,true),(true,false),(false,true);
    INSERT INTO customers VALUES(false,'2026-11-24T00:00:00+06:00',false),(false,'2026-11-23T12:00:00+06:00',true),(true,'2026-11-24T01:00:00+06:00',true);""")
    load(SQL_DIR/'baseline.sql'); before=summary()
    load(SQL_DIR/'candidate.sql'); after=summary()
    assert after == before, 'all dashboard outputs must remain identical'
    assert [after[k] for k in ['todayOrders','todaySales','todayDeliveredRevenue']] == [4,500,300]
    assert [after[k] for k in ['total','totalRevenue','saleCount','aov','conversionRate']] == [6,900,3,300,60]
    assert [after[k] for k in ['products','featuredProducts','customersTotal','customersToday','customersBlocked']] == [2,1,2,1,1]
    denied=subprocess.run(BASE+['-qAt','-c',"SET qa.allowed='false'; SELECT admin_dashboard_summary(now());"],capture_output=True,text=True)
    assert denied.returncode != 0 and 'Not authorized' in denied.stderr
    sql('TRUNCATE orders,products,customers')
    empty=summary(); assert empty['todayOrders']==0 and empty['aov']==0 and empty['conversionRate']==0
    print('PASS: all-field equivalence, Dhaka midnight/indexable today values, all-time totals, product/customer totals, authorization guard, empty dataset')
finally:
    run(['pg_ctl','-D',str(work/'data'),'-m','immediate','-w','stop'],preexec_fn=local_user)
