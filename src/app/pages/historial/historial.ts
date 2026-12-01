import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HistorialService } from '../../services/historial.service';
import { MascotaService } from '../../services/mascota.service';
import { Atencion } from '../../models/atencion.model';
import { PerfilMascota } from '../../models/mascota.model';

@Component({
  standalone: true,
  imports: [FormsModule],
  templateUrl: './historial.html'
})
export class Historial implements OnInit {
  readonly servicio = inject(HistorialService);
  private readonly mascotaService = inject(MascotaService);

  readonly mascotas = signal<PerfilMascota[]>([]);
  readonly lista = signal<Atencion[]>([]);
  readonly error = signal('');
  mascotaId = 0;
  busqueda = '';

  // HU07: mascotas registradas en la BD
  ngOnInit(): void {
    this.mascotaService.listar().subscribe({
      next: (lista) => {
        this.mascotas.set(lista);
        if (lista.length > 0) {
          this.seleccionarMascota(lista[0].id);
        }
      },
      error: (respuesta) => this.error.set(respuesta.error?.mensaje ?? 'No se pudo conectar con el servidor.')
    });
  }

  seleccionarMascota(id: number): void {
    this.mascotaId = Number(id);
    this.error.set('');
    this.servicio.listar(this.mascotaId).subscribe({
      next: (atenciones) => this.lista.set(atenciones),
      error: (respuesta) => {
        this.lista.set([]);
        this.error.set(respuesta.error?.mensaje ?? 'No se pudo conectar con el servidor.');
      }
    });
  }

  get atenciones(): Atencion[] {
    const termino = this.busqueda.trim().toLowerCase();
    return this.lista().filter(a => !termino || `${a.fecha} ${a.diagnostico} ${a.tratamiento} ${a.observaciones ?? ''}`.toLowerCase().includes(termino));
  }

  get mascotaSeleccionada() { return this.mascotas().find(m => m.id === Number(this.mascotaId)); }
}
