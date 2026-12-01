import { inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { LoginResponse, RegistroRequest, Usuario } from '../models/usuario.model';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;

  usuarioActual = signal<Usuario | null>(this.leerSesion());
  correoRegistrado = signal('');

  // HU01: registro de dueño de mascota
  registrar(datos: RegistroRequest): Observable<{ mensaje: string }> {
    return this.http.post<{ mensaje: string }>(`${this.apiUrl}/auth/registro`, datos).pipe(
      tap(() => this.correoRegistrado.set(datos.correo.toLowerCase()))
    );
  }

  // HU02: inicio de sesión, guarda el token y el usuario
  ingresar(correo: string, contrasena: string): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${this.apiUrl}/auth/login`, { correo, contrasena }).pipe(
      tap(respuesta => {
        localStorage.setItem('token', respuesta.token);
        localStorage.setItem('usuario', JSON.stringify(respuesta.usuario));
        this.usuarioActual.set(respuesta.usuario);
      })
    );
  }

  salir(): void {
    localStorage.removeItem('token');
    localStorage.removeItem('usuario');
    this.usuarioActual.set(null);
  }

  private leerSesion(): Usuario | null {
    try {
      const raw = localStorage.getItem('usuario');
      return raw && localStorage.getItem('token') ? JSON.parse(raw) as Usuario : null;
    } catch {
      return null;
    }
  }
}
