<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Kolom video_url pada bab: tautan video materi YouTube untuk
     * mode Video Materi. Kosong (null) berarti bab belum punya
     * video; di mode Video Materi bab seperti itu tampil redup
     * dan tidak bisa dibuka.
     */
    public function up(): void
    {
        Schema::table('bab', function (Blueprint $table) {
            $table->string('video_url', 500)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('bab', function (Blueprint $table) {
            $table->dropColumn('video_url');
        });
    }
};
