import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Atencion, AtencionRequest } from '../models/atencion.model';

@Injectable({ providedIn: 'root' })
export class HistorialService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;

  // HU07: historial clínico de una mascota (más reciente primero)
  listar(mascotaId: number): Observable<Atencion[]> {
    return this.http.get<Atencion[]>(`${this.apiUrl}/mascotas/${mascotaId}/atenciones`);
  }

  // HU08: registrar atención clínica
  registrar(datos: AtencionRequest): Observable<Atencion> {
    return this.http.post<Atencion>(`${this.apiUrl}/atenciones`, datos);
  }
}
