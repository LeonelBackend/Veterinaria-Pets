import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { CitaService } from '../../services/cita.service';
import { Cita } from '../../models/cita.model';

@Component({
  selector: 'app-agenda-recepcion',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './agenda-recepcion.html',
})
export class AgendaRecepcion implements OnInit {
  readonly servicio = inject(CitaService);
  readonly auth = inject(AuthService);

  fechaSeleccionada = this.servicio.fechaHoy();
  readonly citas = signal<Cita[]>([]);
  readonly citaActualizada = signal<Cita | null>(null);
  readonly error = signal('');

  ngOnInit(): void {
    this.cargarAgenda();
  }

  cambiarFecha(fecha: string): void {
    this.fechaSeleccionada = fecha;
    this.citaActualizada.set(null);
    this.cargarAgenda();
  }

  cargarAgenda(): void {
    this.error.set('');
    if (!this.fechaSeleccionada) {
      this.citas.set([]);
      return;
    }
    this.servicio.listarPorFecha(this.fechaSeleccionada).subscribe({
      next: (lista) => this.citas.set(lista),
      error: (respuesta) => this.error.set(respuesta.error?.mensaje ?? 'No se pudo conectar con el servidor.')
    });
  }

  get totalEnEspera(): number {
    return this.citas().filter(c => c.estado === 'En sala de espera').length;
  }

  marcarLlegada(cita: Cita): void {
    this.error.set('');
    this.servicio.marcarLlegada(cita.id).subscribe({
      next: (actualizada) => {
        this.citaActualizada.set(actualizada);
        this.cargarAgenda();
      },
      error: (respuesta) => this.error.set(respuesta.error?.mensaje ?? 'No se pudo conectar con el servidor.')
    });
  }

  puedeMarcarLlegada(cita: Cita): boolean {
    return cita.estado === 'Pendiente' || cita.estado === 'Confirmada';
  }

  colorEstado(cita: Cita): string {
    switch (cita.estado) {
      case 'Pendiente':
        return 'bg-warning text-dark';
      case 'Confirmada':
        return 'bg-success';
      case 'En sala de espera':
        return 'bg-info text-dark';
      default:
        return 'bg-secondary';
    }
  }
}
