export interface PerfilMascota {
  id: number;
  dueno_id: number;
  propietario: string;
  nombre: string;
  especie: string;
  raza: string;
  peso: number;
  edad: string;
}

export interface MascotaRequest {
  nombre: string;
  especie: string;
  raza: string;
  peso: number;
  edad: string;
}
