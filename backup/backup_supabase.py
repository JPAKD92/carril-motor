"""Respaldo de Supabase (proyecto Carril Motor) a una carpeta de Google Drive.
Uso: python backup_supabase.py [carpeta_destino]
El token (sbp_...) se lee de la variable SUPABASE_TOKEN o del archivo ~/.carril-backup-token (nunca se guarda en el repo).
Guarda cada tabla de 'public' como .json.gz, más usuarios (sin contraseñas) y la lista de buckets. Conserva los últimos 14 respaldos."""
import gzip, json, os, shutil, subprocess, sys, tempfile, datetime, pathlib

REF = 'wnsbsqmeszmwrugxjpvf'
DEST = pathlib.Path(next((a for a in sys.argv[1:] if not a.startswith('--')), None) or r'G:\Mi unidad\Backups Carril Motor')
CONSERVAR = 14
OMITIR = {'pedido_catalogo', 'oraculo_paginas'}   # voluminosas y regenerables desde el ERP / PDFs
PAGINA = 5000

def token():
    t = os.environ.get('SUPABASE_TOKEN')
    if not t:
        f = pathlib.Path.home() / '.carril-backup-token'
        if f.exists(): t = f.read_text().strip()
    if not t: sys.exit('Falta el token: variable SUPABASE_TOKEN o archivo ~/.carril-backup-token')
    return t

TOKEN = token()

def sql(q):
    with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False, encoding='utf-8') as f:
        json.dump({'query': q}, f); path = f.name
    try:   # curl: urllib recibe 403 de Cloudflare
        r = subprocess.run(['curl', '-s', '-X', 'POST', f'https://api.supabase.com/v1/projects/{REF}/database/query',
                            '-H', f'Authorization: Bearer {TOKEN}', '-H', 'Content-Type: application/json', '--data-binary', f'@{path}'],
                           capture_output=True, text=True, encoding='utf-8', timeout=300)
    finally: os.unlink(path)
    d = json.loads(r.stdout)
    if isinstance(d, dict) and 'message' in d: raise RuntimeError(d['message'])
    return d

def main():
    if '--forzar' not in sys.argv and DEST.exists():   # evita duplicar si ya hay uno reciente (la tarea corre al iniciar sesión y a mediodía)
        previos = sorted(p for p in DEST.iterdir() if p.is_dir())
        if previos and (datetime.datetime.now().timestamp() - previos[-1].stat().st_mtime) < 20 * 3600:
            print('Ya hay un respaldo de las últimas 20 horas; no se repite.'); return
    stamp = datetime.datetime.now().strftime('%Y-%m-%d_%H%M')
    out = DEST / stamp; out.mkdir(parents=True, exist_ok=True)
    tablas = [r['t'] for r in sql("select table_name t from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1")]
    resumen = {}
    for t in tablas:
        if t in OMITIR: resumen[t] = 'omitida'; continue
        filas = []; off = 0
        while True:
            lote = sql(f'select * from public."{t}" order by 1 limit {PAGINA} offset {off}')
            filas += lote
            if len(lote) < PAGINA: break
            off += PAGINA
        with gzip.open(out / f'{t}.json.gz', 'wt', encoding='utf-8') as f: json.dump(filas, f, default=str, ensure_ascii=False)
        resumen[t] = len(filas)
    usuarios = sql("select id,email,created_at,last_sign_in_at,raw_user_meta_data from auth.users")
    (out / '_usuarios_auth.json').write_text(json.dumps(usuarios, ensure_ascii=False, default=str), encoding='utf-8')
    (out / '_buckets.json').write_text(json.dumps(sql("select bucket_id,name,created_at from storage.objects"), default=str), encoding='utf-8')
    (out / '_resumen.json').write_text(json.dumps({'fecha': stamp, 'tablas': resumen}, indent=1), encoding='utf-8')
    viejos = sorted([p for p in DEST.iterdir() if p.is_dir()])[:-CONSERVAR]
    for p in viejos: shutil.rmtree(p, ignore_errors=True)
    print(f'OK {out} · {len(tablas)} tablas · {sum(v for v in resumen.values() if isinstance(v, int))} filas')

if __name__ == '__main__': main()
