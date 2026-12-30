<?php
// REKONSTRUKSI untuk paket lokal Yoga (2026-12-11): berkas asli tidak ada
// di workspace Afif; ditulis ulang dari pemakaian di controller/frontend.
// Kalau Yoga/Afif punya berkas aslinya dari server, pakai yang asli.

namespace Database\Seeders;
use Illuminate\Database\Seeder;
class DatabaseSeeder extends Seeder {
    public function run(): void { $this->call([BankSeeder::class, LinguaPlayTemplateSeeder::class]); }
}
