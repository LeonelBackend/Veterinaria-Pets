"""
AWS Lambda - Veterinaria Pets
Runtime: Python 3.12
API Gateway: HTTP API, payload format 2.0 (rutas ANY / y ANY /{proxy+})
DB: MySQL 8 / Amazon RDS (toda lectura/escritura pasa por procedimientos almacenados)
"""
import os, json, re, base64, logging
from datetime import datetime, date, timedelta, timezone
from decimal import Decimal

import pymysql
import bcrypt
import jwt

logger = logging.getLogger()
logger.setLevel(logging.INFO)

JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
JWT_EXPIRES_MINUTES = int(os.getenv("JWT_EXPIRES_MINUTES", "60"))
DB_HOST = os.environ["DB_HOST"]
DB_PORT = int(os.getenv("DB_PORT", "3306"))
DB_NAME = os.environ["DB_NAME"]
DB_USER = os.environ["DB_USER"]
DB_PASSWORD = os.environ["DB_PASSWORD"]
DB_CONNECT_TIMEOUT = int(os.getenv("DB_CONNECT_TIMEOUT", "5"))
CORS_ORIGINS = [o.strip() for o in os.getenv(
    "CORS_ORIGINS", "http://localhost:4200,http://localhost:4201").split(",") if o.strip()]

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
DNI_RE = re.compile(r"^\d{8}$")
CELULAR_RE = re.compile(r"^9\d{8}$")
FECHA_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
ESPECIES = {"Perro", "Gato", "Otro"}
SERVICIOS = {"Consulta general", "Vacunación", "Desparasitación", "Baño", "Cirugía menor"}
HORARIOS = {"09:00", "10:00", "11:00", "12:00", "15:00", "16:00", "17:00", "18:00"}
ESTADOS_DUENO = {"Confirmada", "Cancelada"}
ZONA_PERU = timezone(timedelta(hours=-5))

# Errores de negocio lanzados por los SP con SIGNAL (MYSQL_ERRNO -> código HTTP)
SP_ERRORS = {30400: 400, 30403: 403, 30404: 404, 30409: 409}


class ApiError(Exception):
    def __init__(self, status, message):
        self.status = status
        self.message = message


def json_default(value):
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return float(value)
    return str(value)


def get_origin(event):
    headers = event.get("headers") or {}
    origin = headers.get("origin") or headers.get("Origin") or ""
    return origin if origin in CORS_ORIGINS else CORS_ORIGINS[0]


def response(status, body=None, origin="*"):
    return {
        "statusCode": status,
        "headers": {
            "content-type": "application/json; charset=utf-8",
            "access-control-allow-origin": origin,
            "access-control-allow-headers": "authorization,content-type",
            "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
            "vary": "Origin",
        },
        "body": "" if body is None else json.dumps(body, ensure_ascii=False, default=json_default),
    }


def get_connection():
    return pymysql.connect(
        host=DB_HOST, port=DB_PORT, user=DB_USER, password=DB_PASSWORD,
        database=DB_NAME, charset="utf8mb4",
        cursorclass=pymysql.cursors.DictCursor,
        connect_timeout=DB_CONNECT_TIMEOUT,
        autocommit=False,
        ssl={"check_hostname": True} if os.getenv("DB_SSL", "true").lower() == "true" else None,
    )


def parse_event(event):
    method = event.get("requestContext", {}).get("http", {}).get("method", "GET").upper()
    path = event.get("rawPath", "/").rstrip("/") or "/"
    try:
        body = event.get("body") or "{}"
        if event.get("isBase64Encoded"):
            body = base64.b64decode(body).decode("utf-8")
        data = json.loads(body) if isinstance(body, str) else (body or {})
    except (ValueError, UnicodeDecodeError):
        raise ApiError(400, "El cuerpo de la solicitud no contiene JSON válido.")
    if not isinstance(data, dict):
        raise ApiError(400, "El cuerpo debe ser un objeto JSON.")
    return method, path, data, event.get("queryStringParameters") or {}, event.get("headers") or {}


def call_sp(conn, name, params=()):
    """Ejecuta un procedimiento almacenado y devuelve las filas del primer SELECT."""
    try:
        with conn.cursor() as cur:
            cur.callproc(name, params)
            rows = cur.fetchall()
            while cur.nextset():
                pass
            return list(rows)
    except pymysql.err.MySQLError as exc:
        status = SP_ERRORS.get(exc.args[0]) if exc.args else None
        if status:
            raise ApiError(status, exc.args[1])
        raise


def get_user_from_token(conn, headers):
    auth = headers.get("authorization") or headers.get("Authorization") or ""
    if not auth.startswith("Bearer "):
        raise ApiError(401, "Se requiere un token Bearer.")
    token = auth[7:].strip()
    try:
        claims = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        uid = int(claims["sub"])
    except (jwt.InvalidTokenError, KeyError, ValueError, TypeError):
        raise ApiError(401, "Token inválido o expirado. Vuelve a iniciar sesión.")
    rows = call_sp(conn, "usp_usuario_obtener", (uid,))
    if not rows:
        raise ApiError(401, "Usuario inexistente.")
    return rows[0]


def require_roles(user, *roles):
    if user["rol"] not in roles:
        raise ApiError(403, "No tienes permisos para realizar esta operación.")


def require_fields(data, fields):
    missing = [f for f in fields if data.get(f) is None or str(data.get(f)).strip() == ""]
    if missing:
        raise ApiError(400, "Campos obligatorios: " + ", ".join(missing))


def validate_email(email):
    if not isinstance(email, str) or not EMAIL_RE.match(email.strip()):
        raise ApiError(400, "El correo electrónico no tiene un formato válido.")
    return email.strip().lower()


def validate_password(password):
    if not isinstance(password, str) or len(password) < 6:
        raise ApiError(400, "La contraseña debe tener al menos 6 caracteres.")
    if len(password.encode("utf-8")) > 72:
        raise ApiError(400, "La contraseña no puede superar 72 bytes para bcrypt.")
    return password


def hash_password(password):
    return bcrypt.hashpw(validate_password(password).encode(), bcrypt.gensalt(rounds=10)).decode()


def validate_text(data, field, label, min_len=1, max_len=500):
    value = str(data.get(field) or "").strip()
    if len(value) < min_len:
        raise ApiError(400, f"{label}: debe tener al menos {min_len} caracteres.")
    if len(value) > max_len:
        raise ApiError(400, f"{label}: no puede superar {max_len} caracteres.")
    return value


def parse_date(value, field):
    if not isinstance(value, str) or not FECHA_RE.match(value.strip()):
        raise ApiError(400, f"{field} debe tener formato AAAA-MM-DD.")
    try:
        return datetime.strptime(value.strip(), "%Y-%m-%d").date()
    except ValueError:
        raise ApiError(400, f"{field} no es una fecha válida.")


def parse_id(value, field):
    try:
        number = int(value)
    except (ValueError, TypeError):
        raise ApiError(400, f"{field} debe ser un número entero.")
    if number <= 0:
        raise ApiError(400, f"{field} debe ser mayor a 0.")
    return number


def today_peru():
    return datetime.now(ZONA_PERU).date()


# ---------------------------------------------------------------
# HU01: Registro de dueño de mascota
# ---------------------------------------------------------------
def registro(conn, data):
    require_fields(data, ["nombres", "dni", "celular", "correo", "contrasena"])
    nombres = validate_text(data, "nombres", "Nombres y apellidos", 3, 150)
    dni = str(data["dni"]).strip()
    if not DNI_RE.match(dni):
        raise ApiError(400, "El DNI debe tener 8 dígitos.")
    celular = str(data["celular"]).strip()
    if not CELULAR_RE.match(celular):
        raise ApiError(400, "El celular debe tener 9 dígitos y empezar con 9.")
    email = validate_email(data["correo"])
    if data.get("acepta_datos") is not True:
        raise ApiError(400, "Debes aceptar el tratamiento de tus datos personales.")
    rows = call_sp(conn, "usp_usuario_registrar",
                   (nombres, dni, celular, email, hash_password(data["contrasena"]), 1))
    return {"mensaje": "Cuenta creada correctamente.", "usuario": rows[0]}


# ---------------------------------------------------------------
# HU02: Inicio de sesión (devuelve JWT)
# ---------------------------------------------------------------
def login(conn, data):
    require_fields(data, ["correo", "contrasena"])
    email = validate_email(data["correo"])
    password = str(data["contrasena"])
    rows = call_sp(conn, "usp_usuario_login", (email,))
    user = rows[0] if rows else None
    if not user or len(password.encode("utf-8")) > 72:
        raise ApiError(401, "Correo o contraseña incorrectos.")
    if not bcrypt.checkpw(password.encode(), user["password_hash"].encode()):
        raise ApiError(401, "Correo o contraseña incorrectos.")
    now = datetime.now(timezone.utc)
    token = jwt.encode({
        "sub": str(user["id"]),
        "correo": user["correo"],
        "rol": user["rol"],
        "nombres": user["nombres"],
        "iat": now,
        "exp": now + timedelta(minutes=JWT_EXPIRES_MINUTES),
    }, JWT_SECRET, algorithm=JWT_ALGORITHM)
    return {"token": token, "tipo": "Bearer", "expira_en_minutos": JWT_EXPIRES_MINUTES,
            "usuario": {"id": user["id"], "nombres": user["nombres"],
                        "correo": user["correo"], "rol": user["rol"]}}


def mascotas_routes(conn, method, path, data, user):
    # ---------------------------------------------------------------
    # HU06: Listar mascotas (dueño: las suyas; veterinario/recepción: todas)
    # ---------------------------------------------------------------
    if path == "/mascotas" and method == "GET":
        if user["rol"] == "dueno":
            return call_sp(conn, "usp_mascota_listar_por_dueno", (user["id"],))
        return call_sp(conn, "usp_mascota_listar_todas")

    # ---------------------------------------------------------------
    # HU06: Registrar perfil de mascota
    # ---------------------------------------------------------------
    if path == "/mascotas" and method == "POST":
        require_roles(user, "dueno")
        require_fields(data, ["nombre", "especie", "raza", "peso", "edad"])
        nombre = validate_text(data, "nombre", "Nombre de la mascota", 2, 100)
        if data["especie"] not in ESPECIES:
            raise ApiError(400, "La especie debe ser Perro, Gato u Otro.")
        raza = validate_text(data, "raza", "Raza", 1, 100)
        edad = validate_text(data, "edad", "Edad", 1, 30)
        try:
            peso = round(float(data["peso"]), 2)
        except (ValueError, TypeError):
            raise ApiError(400, "El peso debe ser un número mayor a 0.")
        rows = call_sp(conn, "usp_mascota_registrar",
                       (user["id"], nombre, data["especie"], raza, peso, edad))
        return rows[0]

    # ---------------------------------------------------------------
    # HU07: Historial clínico de una mascota
    # ---------------------------------------------------------------
    match = re.fullmatch(r"/mascotas/(\d+)/atenciones", path)
    if match and method == "GET":
        require_roles(user, "veterinario")
        return call_sp(conn, "usp_atencion_listar_por_mascota", (int(match.group(1)),))

    raise ApiError(404, "Ruta de mascotas no encontrada.")


def citas_routes(conn, method, path, data, query, user):
    # ---------------------------------------------------------------
    # HU03: Horarios ocupados de una fecha
    # ---------------------------------------------------------------
    if path == "/citas/horarios" and method == "GET":
        require_roles(user, "dueno")
        fecha = parse_date(query.get("fecha"), "fecha")
        rows = call_sp(conn, "usp_cita_horarios_ocupados", (fecha,))
        return {"fecha": fecha, "ocupados": [r["hora"] for r in rows]}

    # ---------------------------------------------------------------
    # HU03: Reservar cita
    # ---------------------------------------------------------------
    if path == "/citas" and method == "POST":
        require_roles(user, "dueno")
        require_fields(data, ["mascota_id", "servicio", "fecha", "hora"])
        mascota_id = parse_id(data["mascota_id"], "mascota_id")
        if data["servicio"] not in SERVICIOS:
            raise ApiError(400, "El servicio seleccionado no es válido.")
        fecha = parse_date(data["fecha"], "fecha")
        if fecha < today_peru():
            raise ApiError(400, "No puedes reservar una cita en una fecha pasada.")
        if data["hora"] not in HORARIOS:
            raise ApiError(400, "El horario seleccionado no es válido.")
        rows = call_sp(conn, "usp_cita_registrar",
                       (user["id"], mascota_id, data["servicio"], fecha, data["hora"]))
        return rows[0]

    # ---------------------------------------------------------------
    # HU04: Citas del dueño
    # ---------------------------------------------------------------
    if path == "/citas/mias" and method == "GET":
        require_roles(user, "dueno")
        return call_sp(conn, "usp_cita_listar_por_dueno", (user["id"],))

    # ---------------------------------------------------------------
    # HU05: Agenda diaria para recepción
    # ---------------------------------------------------------------
    if path == "/citas/agenda" and method == "GET":
        require_roles(user, "recepcionista")
        fecha = parse_date(query["fecha"], "fecha") if query.get("fecha") else today_peru()
        return call_sp(conn, "usp_cita_agenda_por_fecha", (fecha,))

    # ---------------------------------------------------------------
    # HU04: El dueño confirma o cancela su cita
    # ---------------------------------------------------------------
    match = re.fullmatch(r"/citas/(\d+)/estado", path)
    if match and method == "PATCH":
        require_roles(user, "dueno")
        require_fields(data, ["estado"])
        if data["estado"] not in ESTADOS_DUENO:
            raise ApiError(400, "Solo puedes cambiar la cita a Confirmada o Cancelada.")
        rows = call_sp(conn, "usp_cita_cambiar_estado",
                       (int(match.group(1)), user["id"], data["estado"]))
        return rows[0]

    # ---------------------------------------------------------------
    # HU05: Registrar llegada del paciente (sala de espera)
    # ---------------------------------------------------------------
    match = re.fullmatch(r"/citas/(\d+)/llegada", path)
    if match and method == "PATCH":
        require_roles(user, "recepcionista")
        rows = call_sp(conn, "usp_cita_marcar_llegada", (int(match.group(1)),))
        return rows[0]

    raise ApiError(404, "Ruta de citas no encontrada.")


def atenciones_routes(conn, method, path, data, user):
    # ---------------------------------------------------------------
    # HU08: Registrar atención clínica
    # ---------------------------------------------------------------
    if path == "/atenciones" and method == "POST":
        require_roles(user, "veterinario")
        require_fields(data, ["mascota_id", "fecha", "diagnostico", "tratamiento"])
        mascota_id = parse_id(data["mascota_id"], "mascota_id")
        fecha = parse_date(data["fecha"], "fecha")
        diagnostico = validate_text(data, "diagnostico", "Diagnóstico", 1, 500)
        tratamiento = validate_text(data, "tratamiento", "Tratamiento", 1, 500)
        observaciones = validate_text(data, "observaciones", "Observaciones", 0, 500)
        rows = call_sp(conn, "usp_atencion_registrar",
                       (mascota_id, user["id"], fecha, diagnostico, tratamiento, observaciones))
        return rows[0]

    raise ApiError(404, "Ruta de atenciones no encontrada.")


def lambda_handler(event, context):
    conn = None
    origin = get_origin(event)
    try:
        method, path, data, query, headers = parse_event(event)
        if method == "OPTIONS":
            return response(204, origin=origin)

        conn = get_connection()

        if path == "/auth/registro" and method == "POST":
            result = registro(conn, data)
        elif path == "/auth/login" and method == "POST":
            result = login(conn, data)
        else:
            user = get_user_from_token(conn, headers)
            if path == "/mascotas" or path.startswith("/mascotas/"):
                result = mascotas_routes(conn, method, path, data, user)
            elif path == "/citas" or path.startswith("/citas/"):
                result = citas_routes(conn, method, path, data, query, user)
            elif path == "/atenciones":
                result = atenciones_routes(conn, method, path, data, user)
            else:
                raise ApiError(404, "Endpoint no encontrado.")

        conn.commit()
        creado = method == "POST" and path in ("/auth/registro", "/mascotas", "/citas", "/atenciones")
        return response(201 if creado else 200, result, origin)

    except ApiError as exc:
        if conn: conn.rollback()
        return response(exc.status, {"mensaje": exc.message}, origin)
    except pymysql.err.IntegrityError as exc:
        if conn: conn.rollback()
        logger.warning("Error de integridad: %s", exc)
        if getattr(exc, "args", [None])[0] == 1062:
            return response(409, {"mensaje": "Ya existe un registro con ese dato único."}, origin)
        return response(409, {"mensaje": "La operación viola una relación o restricción de la base de datos."}, origin)
    except (ValueError, TypeError) as exc:
        if conn: conn.rollback()
        return response(400, {"mensaje": str(exc)}, origin)
    except Exception:
        if conn: conn.rollback()
        logger.exception("Error no controlado")
        return response(500, {"mensaje": "Error interno del servidor."}, origin)
    finally:
        if conn:
            conn.close()
