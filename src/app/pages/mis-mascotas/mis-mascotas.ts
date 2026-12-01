import { Component, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { MascotaService } from '../../services/mascota.service';
import { PerfilMascota } from '../../models/mascota.model';

@Component({
  selector: 'app-mis-mascotas',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './mis-mascotas.html',
})
export class MisMascotas implements OnInit {
  readonly servicio = inject(MascotaService);
  readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly mascotas = signal<PerfilMascota[]>([]);
  readonly mascotaRegistrada = signal<PerfilMascota | null>(null);
  readonly error = signal('');
  readonly cargando = signal(false);

  readonly form = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.minLength(2)]],
    especie: ['', Validators.required],
    raza: ['', Validators.required],
    peso: ['', [Validators.required, Validators.min(0.1)]],
    edad: ['', Validators.required],
  });

  ngOnInit(): void {
    this.cargarMascotas();
  }

  cargarMascotas(): void {
    this.servicio.listar().subscribe({
      next: (lista) => this.mascotas.set(lista),
      error: (respuesta) => this.error.set(respuesta.error?.mensaje ?? 'No se pudo conectar con el servidor.')
    });
  }

  mostrarError(campo: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[campo];
    return control.invalid && (control.dirty || control.touched);
  }

  guardar(): void {
    this.mascotaRegistrada.set(null);
    this.error.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const valores = this.form.getRawValue();
    this.cargando.set(true);
    this.servicio.registrar({
      nombre: valores.nombre.trim(),
      especie: valores.especie,
      raza: valores.raza.trim(),
      peso: Number(valores.peso),
      edad: valores.edad.trim(),
    }).subscribe({
      next: (registrada) => {
        this.cargando.set(false);
        this.mascotaRegistrada.set(registrada);
        this.form.reset();
        this.cargarMascotas();
      },
      error: (respuesta) => {
        this.cargando.set(false);
        this.error.set(respuesta.error?.mensaje ?? 'No se pudo conectar con el servidor.');
      }
    });
  }
}
