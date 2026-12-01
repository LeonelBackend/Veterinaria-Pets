export interface Atencion {
  id: number;
  mascota_id: number;
  veterinario_id: number;
  veterinario: string;
  fecha: string;
  diagnostico: string;
  tratamiento: string;
  observaciones: string | null;
}

export interface AtencionRequest {
  mascota_id: number;
  fecha: string;
  diagnostico: string;
  tratamiento: string;
  observaciones: string;
}
