<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('lp_units', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('owner_id')->nullable()->constrained('users')->cascadeOnDelete();
            $table->foreignId('kelas_id')->nullable()->constrained('kelas')->nullOnDelete();
            $table->unsignedTinyInteger('grade')->default(1)->index();
            $table->unsignedTinyInteger('semester')->default(1);
            $table->string('level', 20)->default('basic');
            $table->string('title', 120);
            $table->string('subtitle', 160)->nullable();
            $table->string('theme_color', 20)->default('#16263E');
            $table->string('icon_key', 30)->default('book');
            $table->string('video_url', 500)->nullable();
            $table->text('summary_notes')->nullable();
            $table->unsignedSmallInteger('sort_order')->default(1);
            $table->boolean('is_locked')->default(false);
            $table->timestamps();
        });

        Schema::create('lp_unit_materials', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('unit_id')->constrained('lp_units')->cascadeOnDelete();
            $table->string('title', 160);
            $table->string('material_type', 20)->default('note');
            $table->text('content')->nullable();
            $table->string('file_url', 500)->nullable();
            $table->unsignedSmallInteger('sort_order')->default(1);
            $table->timestamps();
        });

        Schema::create('lp_questions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('unit_id')->constrained('lp_units')->cascadeOnDelete();
            $table->string('game_type', 20)->index();
            $table->string('prompt_id', 255);
            $table->string('english_text', 255);
            $table->string('phonetic_hint', 255)->nullable();
            $table->json('options');
            $table->string('illustration_key', 40)->nullable();
            $table->unsignedSmallInteger('sort_order')->default(1);
            $table->timestamps();
        });

        Schema::create('lp_game_sessions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('kelas_id')->constrained('kelas')->cascadeOnDelete();
            $table->foreignId('murid_id')->nullable()->constrained('murid')->nullOnDelete();
            $table->foreignId('second_murid_id')->nullable()->constrained('murid')->nullOnDelete();
            $table->foreignId('winner_murid_id')->nullable()->constrained('murid')->nullOnDelete();
            $table->foreignId('unit_id')->nullable()->constrained('lp_units')->nullOnDelete();
            $table->string('unit_title', 160);
            $table->string('game_type', 20);
            $table->unsignedSmallInteger('correct_count');
            $table->unsignedSmallInteger('total_questions');
            $table->unsignedInteger('score_points')->default(0);
            $table->json('details')->nullable();
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('lp_game_sessions');
        Schema::dropIfExists('lp_questions');
        Schema::dropIfExists('lp_unit_materials');
        Schema::dropIfExists('lp_units');
    }
};
