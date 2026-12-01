import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './login.html'
})
export class Login {
  private fb = inject(FormBuilder);
  private router = inject(Router);
  auth = inject(AuthService);

  formulario = this.fb.nonNullable.group({
    correo: [this.auth.correoRegistrado(), [Validators.required, Validators.email]],
    contrasena: ['', Validators.required]
  });

  errorLogin = signal('');
  cargando = signal(false);
  verContrasena = signal(false);

  mostrarError(campo: keyof typeof this.formulario.controls): boolean {
    const control = this.formulario.controls[campo];
    return control.invalid && (control.dirty || control.touched);
  }

  ingresar() {
    this.errorLogin.set('');
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    const { correo, contrasena } = this.formulario.getRawValue();
    this.cargando.set(true);
    this.auth.ingresar(correo, contrasena).subscribe({
      next: () => {
        this.cargando.set(false);
        this.auth.correoRegistrado.set('');
        this.router.navigate(['/']);
      },
      error: (respuesta) => {
        this.cargando.set(false);
        this.errorLogin.set(respuesta.error?.mensaje ?? 'No se pudo conectar con el servidor.');
        this.formulario.controls.contrasena.reset();
      }
    });
  }
}
