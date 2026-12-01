-- =====================================================
-- SISTEMA VETERINARIA PETS
-- BASE DE DATOS MYSQL 8.0+
-- =====================================================
-- Errores de negocio lanzados con SIGNAL desde los SP.
-- El MYSQL_ERRNO indica el codigo HTTP que devuelve la Lambda:
--   30400 -> 400 (dato invalido)
--   30403 -> 403 (sin permiso sobre el registro)
--   30404 -> 404 (registro no encontrado)
--   30409 -> 409 (conflicto: duplicado u horario ocupado)
-- =====================================================

DROP DATABASE IF EXISTS veterinaria_pets;

CREATE DATABASE veterinaria_pets
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE veterinaria_pets;


-- =====================================================
-- 1. TABLA: USUARIOS
-- =====================================================

CREATE TABLE usuarios (

    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    nombres VARCHAR(150) NOT NULL,

    dni CHAR(8) NOT NULL,

    celular CHAR(9) NOT NULL,

    correo VARCHAR(150) NOT NULL,

    password_hash VARCHAR(255) NOT NULL,

    rol ENUM('dueno', 'recepcionista', 'veterinario')
        NOT NULL DEFAULT 'dueno',

    acepta_datos TINYINT(1) NOT NULL DEFAULT 0,

    fecha_registro DATETIME NOT NULL
        DEFAULT CURRENT_TIMESTAMP,

    UNIQUE KEY uk_usuarios_correo (correo),

    INDEX idx_usuarios_rol (rol)

) ENGINE=InnoDB;


-- =====================================================
-- 2. TABLA: MASCOTAS
-- =====================================================

CREATE TABLE mascotas (

    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    dueno_id INT UNSIGNED NOT NULL,

    nombre VARCHAR(100) NOT NULL,

    especie VARCHAR(30) NOT NULL,

    raza VARCHAR(100) NOT NULL,

    peso DECIMAL(6,2) NOT NULL,

    edad VARCHAR(30) NOT NULL,

    CONSTRAINT chk_mascotas_peso
        CHECK (peso > 0),

    CONSTRAINT fk_mascotas_dueno
        FOREIGN KEY (dueno_id)
        REFERENCES usuarios(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    INDEX idx_mascotas_dueno (dueno_id)

) ENGINE=InnoDB;


-- =====================================================
-- 3. TABLA: CITAS
-- =====================================================

CREATE TABLE citas (

    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    dueno_id INT UNSIGNED NOT NULL,

    mascota_id INT UNSIGNED NOT NULL,

    servicio VARCHAR(100) NOT NULL,

    fecha DATE NOT NULL,

    hora TIME NOT NULL,

    estado ENUM('Pendiente', 'Confirmada', 'En sala de espera', 'Cancelada')
        NOT NULL DEFAULT 'Pendiente',

    fecha_registro DATETIME NOT NULL
        DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_citas_dueno
        FOREIGN KEY (dueno_id)
        REFERENCES usuarios(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_citas_mascota
        FOREIGN KEY (mascota_id)
        REFERENCES mascotas(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    INDEX idx_citas_dueno (dueno_id),

    INDEX idx_citas_fecha_hora (fecha, hora)

) ENGINE=InnoDB;


-- =====================================================
-- 4. TABLA: ATENCIONES
-- =====================================================

CREATE TABLE atenciones (

    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    mascota_id INT UNSIGNED NOT NULL,

    veterinario_id INT UNSIGNED NOT NULL,

    fecha DATE NOT NULL,

    diagnostico VARCHAR(500) NOT NULL,

    tratamiento VARCHAR(500) NOT NULL,

    observaciones VARCHAR(500) NULL,

    CONSTRAINT fk_atenciones_mascota
        FOREIGN KEY (mascota_id)
        REFERENCES mascotas(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_atenciones_veterinario
        FOREIGN KEY (veterinario_id)
        REFERENCES usuarios(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    INDEX idx_atenciones_mascota_fecha (mascota_id, fecha)

) ENGINE=InnoDB;


-- =====================================================
-- 5. PROCEDIMIENTOS ALMACENADOS
-- =====================================================

DELIMITER $$

-- -----------------------------------------------------
-- HU01: Registrar dueño de mascota
-- -----------------------------------------------------
CREATE PROCEDURE usp_usuario_registrar(
    IN p_nombres VARCHAR(150),
    IN p_dni CHAR(8),
    IN p_celular CHAR(9),
    IN p_correo VARCHAR(150),
    IN p_password_hash VARCHAR(255),
    IN p_acepta_datos TINYINT
)
BEGIN
    IF p_acepta_datos <> 1 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Debes aceptar el tratamiento de tus datos personales.', MYSQL_ERRNO = 30400;
    END IF;

    IF EXISTS (SELECT 1 FROM usuarios WHERE correo = p_correo) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Ya existe una cuenta con ese correo.', MYSQL_ERRNO = 30409;
    END IF;

    INSERT INTO usuarios (nombres, dni, celular, correo, password_hash, rol, acepta_datos)
    VALUES (p_nombres, p_dni, p_celular, p_correo, p_password_hash, 'dueno', 1);

    SELECT id, nombres, correo, rol, fecha_registro
    FROM usuarios
    WHERE id = LAST_INSERT_ID();
END$$

-- -----------------------------------------------------
-- HU02: Obtener usuario por correo para el login
-- -----------------------------------------------------
CREATE PROCEDURE usp_usuario_login(
    IN p_correo VARCHAR(150)
)
BEGIN
    SELECT id, nombres, correo, password_hash, rol
    FROM usuarios
    WHERE correo = p_correo;
END$$

-- -----------------------------------------------------
-- Obtener usuario por id (validacion del token)
-- -----------------------------------------------------
CREATE PROCEDURE usp_usuario_obtener(
    IN p_id INT
)
BEGIN
    SELECT id, nombres, correo, rol
    FROM usuarios
    WHERE id = p_id;
END$$

-- -----------------------------------------------------
-- HU06: Registrar mascota del dueño
-- -----------------------------------------------------
CREATE PROCEDURE usp_mascota_registrar(
    IN p_dueno_id INT,
    IN p_nombre VARCHAR(100),
    IN p_especie VARCHAR(30),
    IN p_raza VARCHAR(100),
    IN p_peso DECIMAL(6,2),
    IN p_edad VARCHAR(30)
)
BEGIN
    IF p_peso IS NULL OR p_peso <= 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'El peso debe ser mayor a 0 kg.', MYSQL_ERRNO = 30400;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM usuarios WHERE id = p_dueno_id AND rol = 'dueno') THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Solo un dueño puede registrar mascotas.', MYSQL_ERRNO = 30403;
    END IF;

    INSERT INTO mascotas (dueno_id, nombre, especie, raza, peso, edad)
    VALUES (p_dueno_id, p_nombre, p_especie, p_raza, p_peso, p_edad);

    SELECT m.id, m.dueno_id, u.nombres AS propietario,
           m.nombre, m.especie, m.raza, m.peso, m.edad
    FROM mascotas m
    JOIN usuarios u ON u.id = m.dueno_id
    WHERE m.id = LAST_INSERT_ID();
END$$

-- -----------------------------------------------------
-- HU06: Listar mascotas de un dueño
-- -----------------------------------------------------
CREATE PROCEDURE usp_mascota_listar_por_dueno(
    IN p_dueno_id INT
)
BEGIN
    SELECT m.id, m.dueno_id, u.nombres AS propietario,
           m.nombre, m.especie, m.raza, m.peso, m.edad
    FROM mascotas m
    JOIN usuarios u ON u.id = m.dueno_id
    WHERE m.dueno_id = p_dueno_id
    ORDER BY m.nombre;
END$$

-- -----------------------------------------------------
-- HU07: Listar todas las mascotas (veterinario / recepcion)
-- -----------------------------------------------------
CREATE PROCEDURE usp_mascota_listar_todas()
BEGIN
    SELECT m.id, m.dueno_id, u.nombres AS propietario,
           m.nombre, m.especie, m.raza, m.peso, m.edad
    FROM mascotas m
    JOIN usuarios u ON u.id = m.dueno_id
    ORDER BY m.nombre, u.nombres;
END$$

-- -----------------------------------------------------
-- HU03: Horarios ocupados de una fecha (las canceladas no cuentan)
-- -----------------------------------------------------
CREATE PROCEDURE usp_cita_horarios_ocupados(
    IN p_fecha DATE
)
BEGIN
    SELECT TIME_FORMAT(hora, '%H:%i') AS hora
    FROM citas
    WHERE fecha = p_fecha
      AND estado <> 'Cancelada'
    ORDER BY hora;
END$$

-- -----------------------------------------------------
-- HU03: Reservar cita
-- -----------------------------------------------------
CREATE PROCEDURE usp_cita_registrar(
    IN p_dueno_id INT,
    IN p_mascota_id INT,
    IN p_servicio VARCHAR(100),
    IN p_fecha DATE,
    IN p_hora TIME
)
BEGIN
    -- Fecha actual en hora de Peru (UTC-5)
    IF p_fecha < DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'No puedes reservar una cita en una fecha pasada.', MYSQL_ERRNO = 30400;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM mascotas WHERE id = p_mascota_id) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'La mascota seleccionada no existe.', MYSQL_ERRNO = 30404;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM mascotas WHERE id = p_mascota_id AND dueno_id = p_dueno_id) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'La mascota seleccionada no está registrada a tu nombre.', MYSQL_ERRNO = 30403;
    END IF;

    IF EXISTS (SELECT 1 FROM citas
               WHERE fecha = p_fecha AND hora = p_hora AND estado <> 'Cancelada') THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'El horario seleccionado ya está ocupado. Elige otro.', MYSQL_ERRNO = 30409;
    END IF;

    INSERT INTO citas (dueno_id, mascota_id, servicio, fecha, hora, estado)
    VALUES (p_dueno_id, p_mascota_id, p_servicio, p_fecha, p_hora, 'Pendiente');

    SELECT c.id, c.dueno_id, c.mascota_id, m.nombre AS mascota, m.especie,
           c.servicio, DATE_FORMAT(c.fecha, '%Y-%m-%d') AS fecha,
           TIME_FORMAT(c.hora, '%H:%i') AS hora, c.estado
    FROM citas c
    JOIN mascotas m ON m.id = c.mascota_id
    WHERE c.id = LAST_INSERT_ID();
END$$

-- -----------------------------------------------------
-- HU04: Listar citas del dueño
-- -----------------------------------------------------
CREATE PROCEDURE usp_cita_listar_por_dueno(
    IN p_dueno_id INT
)
BEGIN
    SELECT c.id, c.dueno_id, c.mascota_id, m.nombre AS mascota, m.especie,
           c.servicio, DATE_FORMAT(c.fecha, '%Y-%m-%d') AS fecha,
           TIME_FORMAT(c.hora, '%H:%i') AS hora, c.estado
    FROM citas c
    JOIN mascotas m ON m.id = c.mascota_id
    WHERE c.dueno_id = p_dueno_id
    ORDER BY c.fecha, c.hora;
END$$

-- -----------------------------------------------------
-- HU04: El dueño confirma o cancela su cita
-- -----------------------------------------------------
CREATE PROCEDURE usp_cita_cambiar_estado(
    IN p_cita_id INT,
    IN p_dueno_id INT,
    IN p_estado VARCHAR(20)
)
BEGIN
    DECLARE v_estado VARCHAR(20);

    IF p_estado NOT IN ('Confirmada', 'Cancelada') THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Solo puedes confirmar o cancelar la cita.', MYSQL_ERRNO = 30400;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM citas WHERE id = p_cita_id) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'La cita no existe.', MYSQL_ERRNO = 30404;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM citas WHERE id = p_cita_id AND dueno_id = p_dueno_id) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Solo puedes modificar tus propias citas.', MYSQL_ERRNO = 30403;
    END IF;

    SELECT estado INTO v_estado FROM citas WHERE id = p_cita_id;

    IF v_estado = 'Cancelada' THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'La cita ya fue cancelada.', MYSQL_ERRNO = 30409;
    END IF;

    IF v_estado = 'En sala de espera' THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'La cita ya está en sala de espera y no puede modificarse.', MYSQL_ERRNO = 30409;
    END IF;

    IF p_estado = 'Confirmada' AND v_estado <> 'Pendiente' THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Solo se pueden confirmar citas pendientes.', MYSQL_ERRNO = 30409;
    END IF;

    UPDATE citas SET estado = p_estado WHERE id = p_cita_id;

    SELECT c.id, c.dueno_id, c.mascota_id, m.nombre AS mascota, m.especie,
           c.servicio, DATE_FORMAT(c.fecha, '%Y-%m-%d') AS fecha,
           TIME_FORMAT(c.hora, '%H:%i') AS hora, c.estado
    FROM citas c
    JOIN mascotas m ON m.id = c.mascota_id
    WHERE c.id = p_cita_id;
END$$

-- -----------------------------------------------------
-- HU05: Agenda del dia para recepcion (orden cronologico)
-- -----------------------------------------------------
CREATE PROCEDURE usp_cita_agenda_por_fecha(
    IN p_fecha DATE
)
BEGIN
    SELECT c.id, c.dueno_id, c.mascota_id, m.nombre AS mascota, m.especie,
           u.nombres AS propietario, u.correo, u.celular,
           c.servicio, DATE_FORMAT(c.fecha, '%Y-%m-%d') AS fecha,
           TIME_FORMAT(c.hora, '%H:%i') AS hora, c.estado
    FROM citas c
    JOIN mascotas m ON m.id = c.mascota_id
    JOIN usuarios u ON u.id = c.dueno_id
    WHERE c.fecha = p_fecha
    ORDER BY c.hora;
END$$

-- -----------------------------------------------------
-- HU05: Registrar llegada del paciente (pasa a sala de espera)
-- -----------------------------------------------------
CREATE PROCEDURE usp_cita_marcar_llegada(
    IN p_cita_id INT
)
BEGIN
    DECLARE v_estado VARCHAR(20);

    IF NOT EXISTS (SELECT 1 FROM citas WHERE id = p_cita_id) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'La cita no existe.', MYSQL_ERRNO = 30404;
    END IF;

    SELECT estado INTO v_estado FROM citas WHERE id = p_cita_id;

    IF v_estado NOT IN ('Pendiente', 'Confirmada') THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Solo se registra la llegada de citas pendientes o confirmadas.', MYSQL_ERRNO = 30409;
    END IF;

    UPDATE citas SET estado = 'En sala de espera' WHERE id = p_cita_id;

    SELECT c.id, c.dueno_id, c.mascota_id, m.nombre AS mascota, m.especie,
           u.nombres AS propietario, u.correo, u.celular,
           c.servicio, DATE_FORMAT(c.fecha, '%Y-%m-%d') AS fecha,
           TIME_FORMAT(c.hora, '%H:%i') AS hora, c.estado
    FROM citas c
    JOIN mascotas m ON m.id = c.mascota_id
    JOIN usuarios u ON u.id = c.dueno_id
    WHERE c.id = p_cita_id;
END$$

-- -----------------------------------------------------
-- HU07: Historial clinico de una mascota (mas reciente primero)
-- -----------------------------------------------------
CREATE PROCEDURE usp_atencion_listar_por_mascota(
    IN p_mascota_id INT
)
BEGIN
    IF NOT EXISTS (SELECT 1 FROM mascotas WHERE id = p_mascota_id) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'La mascota no existe.', MYSQL_ERRNO = 30404;
    END IF;

    SELECT a.id, a.mascota_id, a.veterinario_id, u.nombres AS veterinario,
           DATE_FORMAT(a.fecha, '%Y-%m-%d') AS fecha,
           a.diagnostico, a.tratamiento, a.observaciones
    FROM atenciones a
    JOIN usuarios u ON u.id = a.veterinario_id
    WHERE a.mascota_id = p_mascota_id
    ORDER BY a.fecha DESC, a.id DESC;
END$$

-- -----------------------------------------------------
-- HU08: Registrar atencion clinica
-- -----------------------------------------------------
CREATE PROCEDURE usp_atencion_registrar(
    IN p_mascota_id INT,
    IN p_veterinario_id INT,
    IN p_fecha DATE,
    IN p_diagnostico VARCHAR(500),
    IN p_tratamiento VARCHAR(500),
    IN p_observaciones VARCHAR(500)
)
BEGIN
    IF NOT EXISTS (SELECT 1 FROM mascotas WHERE id = p_mascota_id) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'La mascota no existe.', MYSQL_ERRNO = 30404;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM usuarios WHERE id = p_veterinario_id AND rol = 'veterinario') THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Solo un veterinario puede registrar atenciones.', MYSQL_ERRNO = 30403;
    END IF;

    -- Fecha actual en hora de Peru (UTC-5)
    IF p_fecha > DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'La fecha de atención no puede ser futura.', MYSQL_ERRNO = 30400;
    END IF;

    INSERT INTO atenciones (mascota_id, veterinario_id, fecha, diagnostico, tratamiento, observaciones)
    VALUES (p_mascota_id, p_veterinario_id, p_fecha, p_diagnostico, p_tratamiento, NULLIF(p_observaciones, ''));

    SELECT a.id, a.mascota_id, a.veterinario_id, u.nombres AS veterinario,
           DATE_FORMAT(a.fecha, '%Y-%m-%d') AS fecha,
           a.diagnostico, a.tratamiento, a.observaciones
    FROM atenciones a
    JOIN usuarios u ON u.id = a.veterinario_id
    WHERE a.id = LAST_INSERT_ID();
END$$

DELIMITER ;


-- =====================================================
-- 6. DATOS DE PRUEBA
-- =====================================================
-- Contraseñas (hash bcrypt, costo 10):
--   recepcion@huellitas.pe    / Rec12345
--   veterinario@huellitas.pe  / Vet12345
--   lucia.torres@correo.pe    / Dueno123
-- =====================================================

INSERT INTO usuarios (nombres, dni, celular, correo, password_hash, rol, acepta_datos)
VALUES
(
    'Recepción Huellitas', '00000001', '900000001', 'recepcion@huellitas.pe',
    '$2b$10$UUme8xROWUsabIGjeCO63uuaQ8shrkZamnpkaN9ua8.R9YryYcZ0S',
    'recepcionista', 1
),
(
    'Dra. Veterinaria', '00000002', '900000002', 'veterinario@huellitas.pe',
    '$2b$10$STJg61ds7gth22Ba9rOv2eUcLueleJfdCRW0MZI8qzhoCxg3Xc5n6',
    'veterinario', 1
),
(
    'Lucía Torres', '45678912', '987654321', 'lucia.torres@correo.pe',
    '$2b$10$v/iS/8CRp0UlJ1jT3p5hkewUt/lm5tUEfjkVCmxicD2qZAp9ac.4e',
    'dueno', 1
);

INSERT INTO mascotas (dueno_id, nombre, especie, raza, peso, edad)
VALUES
(3, 'Luna', 'Perro', 'Mestizo', 12.50, '3 años'),
(3, 'Michi', 'Gato', 'Siamés', 4.20, '2 años');

-- Citas: hoy y proximos dias (hora de Peru, UTC-5)
INSERT INTO citas (dueno_id, mascota_id, servicio, fecha, hora, estado)
VALUES
(3, 1, 'Consulta general', DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR), '09:00', 'Confirmada'),
(3, 2, 'Vacunación', DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR), '10:00', 'Pendiente'),
(3, 1, 'Baño', DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR) + INTERVAL 2 DAY, '11:00', 'Pendiente');

INSERT INTO atenciones (mascota_id, veterinario_id, fecha, diagnostico, tratamiento, observaciones)
VALUES
(1, 2, DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR) - INTERVAL 60 DAY,
    'Otitis externa leve en oído derecho.', 'Limpieza ótica y gotas por 7 días.', 'Control en dos semanas.'),
(1, 2, DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR) - INTERVAL 20 DAY,
    'Control anual sin hallazgos.', 'Vacuna séxtuple aplicada.', NULL),
(2, 2, DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR) - INTERVAL 30 DAY,
    'Gastritis leve por cambio de alimento.', 'Dieta blanda y protector gástrico por 5 días.', 'Volver si presenta vómitos.');

-- =====================================================
-- FIN DEL SCRIPT
-- =====================================================
