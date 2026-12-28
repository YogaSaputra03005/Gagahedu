<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Kolom terkunci: bab buatan guru yang dikunci tidak tampil
     * ke siswa yang masuk lewat kode kelas.
     */
    public function up(): void
    {
        Schema::table('bab', function (Blueprint $table) {
            $table->boolean('terkunci')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('bab', function (Blueprint $table) {
            $table->dropColumn('terkunci');
        });
    }
};
