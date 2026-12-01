import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Cita, CitaRequest, EstadoCita, HorariosOcupados } from '../models/cita.model';

@Injectable({ providedIn: 'root' })
export class CitaService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;
  readonly servicios = ['Consulta general', 'Vacunación', 'Desparasitación', 'Baño', 'Cirugía menor'];
  readonly horarios = ['09:00', '10:00', '11:00', '12:00', '15:00', '16:00', '17:00', '18:00'];

  fechaHoy(): string {
    const d = new Date();
    const mes = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${mes}-${dia}`;
  }

  // HU03: horas tomadas en una fecha (las canceladas no cuentan)
  horasOcupadas(fecha: string): Observable<HorariosOcupados> {
    return this.http.get<HorariosOcupados>(`${this.apiUrl}/citas/horarios`, { params: { fecha } });
  }

  // HU03: registrar una cita nueva (queda Pendiente)
  reservar(datos: CitaRequest): Observable<Cita> {
    return this.http.post<Cita>(`${this.apiUrl}/citas`, datos);
  }

  // HU04: citas del dueño, de la más próxima a la más lejana
  listarMias(): Observable<Cita[]> {
    return this.http.get<Cita[]>(`${this.apiUrl}/citas/mias`);
  }

  // HU04: el dueño confirma o cancela su cita
  cambiarEstado(id: number, estado: EstadoCita): Observable<Cita> {
    return this.http.patch<Cita>(`${this.apiUrl}/citas/${id}/estado`, { estado });
  }

  // HU05: citas de una fecha en orden cronológico
  listarPorFecha(fecha: string): Observable<Cita[]> {
    return this.http.get<Cita[]>(`${this.apiUrl}/citas/agenda`, { params: { fecha } });
  }

  // HU05: registra la llegada del paciente para alertar al veterinario
  marcarLlegada(id: number): Observable<Cita> {
    return this.http.patch<Cita>(`${this.apiUrl}/citas/${id}/llegada`, {});
  }
}
