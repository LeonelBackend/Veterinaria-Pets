export type Rol = 'dueno' | 'recepcionista' | 'veterinario';

// Usuario de la sesión (viene en la respuesta del login)
export interface Usuario {
  id: number;
  nombres: string;
  correo: string;
  rol: Rol;
}

export interface RegistroRequest {
  nombres: string;
  dni: string;
  celular: string;
  correo: string;
  contrasena: string;
  acepta_datos: boolean;
}

export interface LoginResponse {
  token: string;
  tipo: string;
  expira_en_minutos: number;
  usuario: Usuario;
}
