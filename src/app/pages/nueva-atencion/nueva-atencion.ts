import { Component, inject, OnInit, signal } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HistorialService } from '../../services/historial.service';
import { MascotaService } from '../../services/mascota.service';
import { PerfilMascota } from '../../models/mascota.model';

// Fecha de hoy en formato AAAA-MM-DD (hora local)
function hoy(): string {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './nueva-atencion.html'
})
export class NuevaAtencion implements OnInit {
  readonly servicio = inject(HistorialService);
  private readonly mascotaService = inject(MascotaService);
  private readonly fb = inject(FormBuilder);

  readonly mascotas = signal<PerfilMascota[]>([]);
  readonly guardado = signal(false);
  readonly error = signal('');
  readonly cargando = signal(false);

  readonly form = this.fb.nonNullable.group({
    mascotaId: [0, [Validators.required, Validators.min(1)]],
    fecha: [hoy(), Validators.required],
    diagnostico: ['', Validators.required],
    tratamiento: ['', Validators.required],
    observaciones: ['']
  });

  // HU08: mascotas registradas en la BD
  ngOnInit(): void {
    this.mascotaService.listar().subscribe({
      next: (lista) => {
        this.mascotas.set(lista);
        if (lista.length > 0) {
          this.form.patchValue({ mascotaId: lista[0].id });
        }
      },
      error: (respuesta) => this.error.set(respuesta.error?.mensaje ?? 'No se pudo conectar con el servidor.')
    });
  }

  guardar() {
    this.guardado.set(false);
    this.error.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const v = this.form.getRawValue();
    this.cargando.set(true);
    this.servicio.registrar({
      mascota_id: v.mascotaId,
      fecha: v.fecha,
      diagnostico: v.diagnostico.trim(),
      tratamiento: v.tratamiento.trim(),
      observaciones: v.observaciones.trim()
    }).subscribe({
      next: () => {
        this.cargando.set(false);
        this.guardado.set(true);
        this.form.patchValue({fecha: hoy(), diagnostico: '', tratamiento: '', observaciones: ''});
        this.form.markAsPristine();
        this.form.markAsUntouched();
      },
      error: (respuesta) => {
        this.cargando.set(false);
        this.error.set(respuesta.error?.mensaje ?? 'No se pudo conectar con el servidor.');
      }
    });
  }
}
