import { Component, inject, OnInit, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CitaService } from '../../services/cita.service';
import { AuthService } from '../../services/auth.service';
import { MascotaService } from '../../services/mascota.service';
import { Cita } from '../../models/cita.model';
import { PerfilMascota } from '../../models/mascota.model';

// Fecha de hoy en formato AAAA-MM-DD
function hoy(): string {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

// Validador: no permite fechas pasadas
function fechaNoPasada(control: AbstractControl): ValidationErrors | null {
  return control.value && control.value < hoy() ? { fechaPasada: true } : null;
}

@Component({
  selector: 'app-reservar-cita',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './reservar-cita.html',
  styleUrl: './reservar-cita.css',
})
export class ReservarCita implements OnInit {
  readonly servicio = inject(CitaService);
  readonly auth = inject(AuthService);
  private readonly mascotaService = inject(MascotaService);
  private readonly fb = inject(FormBuilder);

  readonly fechaMinima = hoy();
  readonly citaReservada = signal<Cita | null>(null);
  readonly mascotas = signal<PerfilMascota[]>([]);
  readonly mascotasCargadas = signal(false);
  readonly ocupadas = signal<string[]>([]);
  readonly error = signal('');
  readonly cargando = signal(false);

  readonly form = this.fb.nonNullable.group({
    mascotaId: ['', Validators.required],
    tipoServicio: ['', Validators.required],
    fecha: ['', [Validators.required, fechaNoPasada]],
    hora: ['', Validators.required],
  });

  // HU06: solo se puede elegir una mascota registrada por el dueño
  ngOnInit(): void {
    this.mascotaService.listar().subscribe({
      next: (lista) => {
        this.mascotas.set(lista);
        this.mascotasCargadas.set(true);
      },
      error: (respuesta) => this.error.set(respuesta.error?.mensaje ?? 'No se pudo conectar con el servidor.')
    });
  }

  // Consulta las horas ocupadas cada vez que cambia la fecha
  cargarHorarios(): void {
    const fecha = this.form.controls.fecha;
    this.ocupadas.set([]);
    if (fecha.invalid) {
      return;
    }
    this.servicio.horasOcupadas(fecha.value).subscribe({
      next: (respuesta) => {
        this.ocupadas.set(respuesta.ocupados);
        if (this.estaOcupada(this.form.controls.hora.value)) {
          this.form.controls.hora.setValue('');
        }
      },
      error: (respuesta) => this.error.set(respuesta.error?.mensaje ?? 'No se pudo conectar con el servidor.')
    });
  }

  // Devuelve true si la hora ya está tomada en la fecha elegida
  estaOcupada(hora: string): boolean {
    return this.ocupadas().includes(hora);
  }

  reservar(): void {
    this.citaReservada.set(null);
    this.error.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();

    // Si la hora ya está ocupada, no se reserva
    if (this.estaOcupada(v.hora)) {
      this.form.controls.hora.setValue('');
      this.form.controls.hora.markAsTouched();
      return;
    }

    this.cargando.set(true);
    this.servicio.reservar({
      mascota_id: Number(v.mascotaId),
      servicio: v.tipoServicio,
      fecha: v.fecha,
      hora: v.hora,
    }).subscribe({
      next: (cita) => {
        this.cargando.set(false);
        this.citaReservada.set(cita);
        this.form.reset();
        this.ocupadas.set([]);
      },
      error: (respuesta) => {
        this.cargando.set(false);
        this.error.set(respuesta.error?.mensaje ?? 'No se pudo conectar con el servidor.');
        if (respuesta.status === 409) {
          this.cargarHorarios();
        }
      }
    });
  }
}
