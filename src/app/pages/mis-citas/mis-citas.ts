import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CitaService } from '../../services/cita.service';
import { AuthService } from '../../services/auth.service';
import { Cita, EstadoCita } from '../../models/cita.model';

@Component({
  selector: 'app-mis-citas',
  imports: [RouterLink],
  templateUrl: './mis-citas.html',
  styleUrl: './mis-citas.css',
})
export class MisCitas implements OnInit {
  readonly servicio = inject(CitaService);
  readonly auth = inject(AuthService);

  // Solo las citas del dueño que inició sesión (el backend filtra por el token)
  readonly citas = signal<Cita[]>([]);
  readonly cargado = signal(false);
  readonly error = signal('');

  ngOnInit(): void {
    this.cargarCitas();
  }

  cargarCitas(): void {
    this.servicio.listarMias().subscribe({
      next: (lista) => {
        this.citas.set(lista);
        this.cargado.set(true);
      },
      error: (respuesta) => this.error.set(respuesta.error?.mensaje ?? 'No se pudo conectar con el servidor.')
    });
  }

  confirmar(cita: Cita): void {
    this.cambiarEstado(cita, 'Confirmada');
  }

  cancelar(cita: Cita): void {
    if (confirm(`¿Seguro que deseas cancelar la cita de ${cita.mascota} del ${cita.fecha} a las ${cita.hora}?`)) {
      this.cambiarEstado(cita, 'Cancelada');
    }
  }

  private cambiarEstado(cita: Cita, estado: EstadoCita): void {
    this.error.set('');
    this.servicio.cambiarEstado(cita.id, estado).subscribe({
      next: () => this.cargarCitas(),
      error: (respuesta) => this.error.set(respuesta.error?.mensaje ?? 'No se pudo conectar con el servidor.')
    });
  }

  puedeCancelar(cita: Cita): boolean {
    return cita.estado === 'Pendiente' || cita.estado === 'Confirmada';
  }

  colorEstado(cita: Cita): string {
    if (cita.estado === 'Pendiente') return 'bg-warning text-dark';
    if (cita.estado === 'Confirmada') return 'bg-success';
    if (cita.estado === 'En sala de espera') return 'bg-info text-dark';
    return 'bg-secondary';
  }
}
