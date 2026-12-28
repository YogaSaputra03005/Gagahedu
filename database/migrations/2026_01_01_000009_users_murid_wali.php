<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Akun wali murid: penanda murid yang dipantau oleh akun ini.
     * Berkas tujuan: database/migrations/2026_11_30_073000_tambah_murid_pada_users.php
     */
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->foreignId('murid_id')
                ->nullable()
                ->after('sekolah_id')
                ->constrained('murid')
                ->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropConstrainedForeignId('murid_id');
        });
    }
};
