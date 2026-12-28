<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class AdminSeeder extends Seeder
{
    // Membuat akun admin platform (Afif) satu kali.
    // GANTI email dan password di bawah sebelum menjalankan:
    //   php artisan db:seed --class=AdminSeeder
    // Bila akun admin sudah ada, seeder ini berhenti dan tidak
    // mengubah apa pun.
    public function run(): void
    {
        $email = 'admin@gagahedu.id';
        $password = 'ganti-password-ini';

        $sudahAda = User::where('role', 'admin')->first();
        if ($sudahAda) {
            $this->command->warn('Akun admin sudah ada: ' . $sudahAda->email . ' — seeder dilewati.');
            return;
        }

        User::create([
            'name' => 'Admin GagahEdu',
            'email' => $email,
            'password' => Hash::make($password),
            'role' => 'admin',
            'sekolah_id' => null,
        ]);

        $this->command->info('Akun admin dibuat: ' . $email);
    }
}
