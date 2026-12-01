import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { MascotaRequest, PerfilMascota } from '../models/mascota.model';

@Injectable({ providedIn: 'root' })
export class MascotaService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;
  readonly especies = ['Perro', 'Gato', 'Otro'];

  // HU06: el dueño ve sus mascotas; veterinario y recepción ven todas
  listar(): Observable<PerfilMascota[]> {
    return this.http.get<PerfilMascota[]>(`${this.apiUrl}/mascotas`);
  }

  // HU06: registrar perfil de mascota
  registrar(datos: MascotaRequest): Observable<PerfilMascota> {
    return this.http.post<PerfilMascota>(`${this.apiUrl}/mascotas`, datos);
  }
}
