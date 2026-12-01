export type EstadoCita = 'Pendiente' | 'Confirmada' | 'En sala de espera' | 'Cancelada';

export interface Cita {
  id: number;
  dueno_id: number;
  mascota_id: number;
  mascota: string;
  especie: string;
  servicio: string;
  fecha: string;     // formato AAAA-MM-DD
  hora: string;      // formato HH:mm
  estado: EstadoCita;
  propietario?: string;  // solo en la agenda de recepción
  correo?: string;
  celular?: string;
}

export interface CitaRequest {
  mascota_id: number;
  servicio: string;
  fecha: string;
  hora: string;
}

export interface HorariosOcupados {
  fecha: string;
  ocupados: string[];
}
