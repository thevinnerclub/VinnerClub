// Navin's exercise library: the searchable list behind every "Add exercise" dropdown.
// Templates and client lists keep their own copy of each exercise (with the library id),
// so editing or deleting a library entry never silently changes a plan in use.
import type { Exercise, Focus } from './data';

export interface LibraryExercise {
    id: string;
    name: string;
    category: Focus;
    muscles: string;
    equipment: string;
    sets: number;
    reps: string;
    load: string;
    rest: string;
    cues: string;
    /** Animation name: public/exercises/video/<name>.webm and .mp4, still in public/exercises/thumbs/<name>.jpg. */
    gif?: string;
}

const rid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 9)}`;

type Row = [string, Focus, string, string, number, string, string, string, string];

const ROWS: Row[] = [
    ['Back squat', 'Strength', 'Quads, glutes', 'Barbell', 5, '5', '75% 1RM', '2:30', 'Brace, knees track over toes, hit depth'],
    ['Front squat', 'Strength', 'Quads, upper back', 'Barbell', 4, '6', 'RPE 7', '2:00', 'Elbows high, stay upright'],
    ['Goblet squat', 'Strength', 'Quads, glutes', 'Kettlebell', 3, '12', '16 kg', '1:00', 'Chest tall, elbows inside knees'],
    ['Bulgarian split squat', 'Strength', 'Quads, glutes', 'Dumbbells', 3, '10 / side', '2 x 12 kg', '1:30', 'Front shin vertical, lower slowly'],
    ['Conventional deadlift', 'Strength', 'Posterior chain', 'Barbell', 5, '3', '85% 1RM', '3:00', 'Wedge in, push the floor away'],
    ['Romanian deadlift', 'Strength', 'Hamstrings, glutes', 'Barbell', 4, '8', 'RPE 7', '2:00', 'Soft knees, hips back, flat back'],
    ['Hip thrust', 'Strength', 'Glutes', 'Barbell', 4, '10', 'RPE 8', '1:30', 'Chin tucked, full lockout'],
    ['Bench press', 'Strength', 'Chest, triceps', 'Barbell', 4, '6', 'RPE 8', '2:00', 'Shoulder blades pinned, feet planted'],
    ['Overhead press', 'Strength', 'Shoulders, triceps', 'Barbell', 4, '6', 'RPE 7', '2:00', 'Squeeze glutes, head through at the top'],
    ['Push-up', 'Strength', 'Chest, core', 'Bodyweight', 4, '12', 'Bodyweight', '0:45', 'Body in one straight line'],
    ['Pull-up', 'Strength', 'Lats, biceps', 'Pull-up bar', 4, '6', 'Bodyweight', '1:30', 'Full hang to chin over bar'],
    ['Barbell row', 'Strength', 'Upper back, lats', 'Barbell', 4, '8', 'RPE 8', '1:30', 'Torso at 45 degrees, pull to the belly'],
    ['Single-arm dumbbell row', 'Strength', 'Lats', 'Dumbbell', 3, '10 / side', '20 kg', '1:00', 'No twisting'],
    ['Farmer carry', 'Strength', 'Grip, core', 'Kettlebells', 3, '50 m', '2 x 24 kg', '1:00', 'Tall posture, short steps'],
    ['Back extension', 'Strength', 'Lower back, glutes', 'Back extension bench', 3, '12', '10 kg plate', '1:00', 'Move from the hips'],
    ['Assault bike', 'Conditioning', 'Full body', 'Air bike', 6, '40 s on / 20 s off', 'Zone 4', '2:00', 'Drive with arms and legs'],
    ['Rower', 'Conditioning', 'Full body', 'Rower', 4, '500 m', '2:05 pace', '1:30', 'Legs, body, arms'],
    ['Ski erg', 'Conditioning', 'Lats, core', 'Ski erg', 4, '250 m', 'Hard', '1:00', 'Hinge and pull down'],
    ['Treadmill intervals', 'Conditioning', 'Legs', 'Treadmill', 6, '400 m', '5 km pace', '1:30', 'Relaxed shoulders'],
    ['Jump rope', 'Conditioning', 'Calves', 'Jump rope', 5, '60 s', 'Steady', '0:30', 'Light on the toes'],
    ['Shuttle runs', 'Conditioning', 'Legs', 'Cones', 6, '20 m x 4', 'Max effort', '1:30', 'Stay low on the turns'],
    ['Easy run', 'Conditioning', 'Legs', 'None', 1, '20 min', 'Zone 2', '-', 'Conversational pace'],
    ['Kettlebell swing', 'Cross training', 'Posterior chain', 'Kettlebell', 4, '15', '16 kg', '0:45', 'Snap the hips, arms are ropes'],
    ['Wall balls', 'Cross training', 'Legs, shoulders', 'Medicine ball', 4, '20', '6 kg', '1:00', 'Full squat, hit the target'],
    ['Burpee', 'Cross training', 'Full body', 'Bodyweight', 4, '10', 'Bodyweight', '1:00', 'Chest to floor, jump at the top'],
    ['Burpee broad jump', 'Cross training', 'Full body', 'Bodyweight', 3, '10', 'Bodyweight', '1:30', 'Land soft'],
    ['Sled push', 'Cross training', 'Legs', 'Sled', 4, '25 m', '100 kg', '1:00', 'Arms locked, drive low'],
    ['Box step-up', 'Cross training', 'Quads, glutes', 'Box', 4, '10 / side', '50 cm box', '0:45', 'Whole foot on the box'],
    ['Thruster', 'Cross training', 'Legs, shoulders', 'Dumbbells', 4, '12', '2 x 10 kg', '1:00', 'Use the squat to drive the weight up'],
    ['Box jump', 'Cross training', 'Legs', 'Box', 4, '8', '60 cm box', '1:00', 'Step down, never jump down'],
    ['Sandbag lunge', 'Cross training', 'Legs, core', 'Sandbag', 3, '20 m', '20 kg', '1:00', 'Back knee kisses the floor'],
    ['Dead bug', 'Mobility', 'Core', 'Bodyweight', 3, '10 / side', 'Bodyweight', '0:30', 'Low back pressed down'],
    ['Copenhagen plank', 'Mobility', 'Adductors, core', 'Bench', 3, '30 s / side', 'Bodyweight', '1:00', 'Hips high'],
    ["World's greatest stretch", 'Mobility', 'Hips, thoracic spine', 'Bodyweight', 2, '5 / side', 'Bodyweight', '-', 'Slow, breathe into it'],
    ['90/90 hip switch', 'Mobility', 'Hips', 'Bodyweight', 2, '8 / side', 'Bodyweight', '-', 'Sit tall'],
    ['Cat-cow', 'Mobility', 'Spine', 'Bodyweight', 2, '10', 'Bodyweight', '-', 'Move one segment at a time'],
    ['Band pull-apart', 'Mobility', 'Upper back, shoulders', 'Resistance band', 3, '15', 'Light band', '0:30', 'Squeeze the shoulder blades'],
    ['Ankle rocks', 'Mobility', 'Ankles', 'Bodyweight', 2, '10 / side', 'Bodyweight', '-', 'Heel stays down'],
    // Added with the exercise animations
    ['Dumbbell bench press', 'Strength', 'Chest, triceps, front delts', 'Dumbbells, bench', 4, '10', '2 x 20 kg', '1:30', 'Wide and slow, deep stretch at the chest'],
    ['Dumbbell shoulder press', 'Strength', 'Shoulders, triceps', 'Dumbbells', 4, '10', '2 x 14 kg', '1:30', 'Drive straight up, head through'],
    ['Bicep curl', 'Strength', 'Biceps, forearms', 'Dumbbells', 3, '12', '2 x 10 kg', '1:00', 'Slow 3 second lowering'],
    ['Overhead tricep extension', 'Strength', 'Triceps', 'Dumbbell', 3, '12', '14 kg', '1:00', 'Elbows point up, lower behind the head'],
    ['Bench dip', 'Strength', 'Triceps, chest, shoulders', 'Bench', 3, '12', 'Bodyweight', '1:00', 'Bend elbows straight back to 90 degrees'],
    ['Dumbbell lunge', 'Strength', 'Quads, glutes', 'Dumbbells', 3, '10 / side', '2 x 10 kg', '1:00', 'Drop straight down, torso tall'],
    ['Glute bridge', 'Strength', 'Glutes, hamstrings', 'Bodyweight', 3, '15', 'Bodyweight', '0:45', 'Drive hips up through the heels'],
    ['Crunch', 'Mobility', 'Abs', 'Bodyweight', 3, '20', 'Bodyweight', '0:30', 'Curl ribs toward hips, exhale'],
    ['Lying leg raise', 'Mobility', 'Lower abs, hip flexors', 'Bodyweight', 3, '12', 'Bodyweight', '0:45', 'Legs straight, lift to vertical'],
    ['Mountain climber', 'Conditioning', 'Core, hip flexors, shoulders', 'Bodyweight', 4, '30 s', 'Fast', '0:30', 'Knee to chest, hips stay level'],
    ['Calf raise', 'Strength', 'Calves', 'Bodyweight', 3, '20', 'Bodyweight', '0:45', 'Push up as high as you can'],
    ['Good morning', 'Strength', 'Hamstrings, lower back, glutes', 'Barbell', 3, '10', 'Light', '1:30', 'Hips back, torso near parallel'],
    ['Jump squat', 'Conditioning', 'Quads, glutes, calves', 'Bodyweight', 4, '10', 'Explosive', '1:00', 'Squat down, arms swing back, land soft'],
    ['Forearm plank', 'Mobility', 'Core, shoulders, glutes', 'Bodyweight', 3, '45 s', 'Bodyweight', '0:45', 'Elbows under shoulders, body in one line'],
    ['Sit-up', 'Mobility', 'Abs, hip flexors', 'Bodyweight', 3, '15', 'Bodyweight', '0:45', 'Curl up smoothly, exhale'],
    ['Superman', 'Mobility', 'Lower back, glutes', 'Bodyweight', 3, '12', 'Bodyweight', '0:30', 'Raise arms, chest and legs together'],
    ['Skull crusher', 'Strength', 'Triceps', 'EZ bar, bench', 3, '10', 'RPE 8', '1:00', 'Bend only at the elbows'],
    ['Dumbbell pullover', 'Strength', 'Lats, chest, triceps', 'Dumbbell, bench', 3, '12', '16 kg', '1:00', 'Arc it back behind your head'],
    ['Incline dumbbell press', 'Strength', 'Upper chest, shoulders, triceps', 'Dumbbells, incline bench', 4, '10', '2 x 18 kg', '1:30', 'Elbows down and out to the upper chest'],
    ['Front raise', 'Strength', 'Front delts', 'Dumbbells', 3, '12', '2 x 6 kg', '0:45', 'Lift straight forward, no swing'],
    ['Upright row', 'Strength', 'Shoulders, traps', 'Dumbbells', 3, '12', '2 x 8 kg', '0:45', 'Lead with the elbows, straight up'],
    ['Hammer curl', 'Strength', 'Biceps, forearms', 'Dumbbells', 3, '12', '2 x 10 kg', '1:00', 'Thumbs up, elbows stay pinned'],
    ['Lat pulldown', 'Strength', 'Lats, biceps', 'Cable machine', 4, '10', 'RPE 8', '1:30', 'Drive elbows down to your ribs'],
    ['Seated cable row', 'Strength', 'Lats, upper back, biceps', 'Cable machine', 4, '10', 'RPE 8', '1:30', 'Pull the handle to your belly'],
    ['Leg extension', 'Strength', 'Quads', 'Leg extension machine', 3, '12', 'RPE 8', '1:00', 'Straighten the legs, toes up'],
    ['Lying leg curl', 'Strength', 'Hamstrings', 'Leg curl machine', 3, '12', 'RPE 8', '1:00', 'Curl heels toward glutes'],
    ['High knees', 'Conditioning', 'Hip flexors, quads, cardio', 'Bodyweight', 4, '30 s', 'Fast', '0:30', 'Knee to hip height, stay on the balls of your feet'],
    ['Bicycle crunch', 'Mobility', 'Abs, obliques', 'Bodyweight', 3, '20', 'Bodyweight', '0:30', 'Elbow toward the opposite knee'],
    ['Wall sit', 'Strength', 'Quads, glutes', 'Wall', 3, '45 s', 'Bodyweight', '1:00', 'Back flat on the wall, thighs parallel'],
    ['Inverted row', 'Strength', 'Lats, upper back, biceps', 'Bar or rings', 3, '10', 'Bodyweight', '1:00', 'Pull chest to the bar'],
];

/** Which animation belongs to which library exercise. */
export const ANIMATIONS: Record<string, string> = {
    'Back squat': '01_barbell_back_squat',
    'Conventional deadlift': '02_deadlift',
    'Bench press': '03_barbell_bench_press',
    'Dumbbell bench press': '04_dumbbell_bench_press',
    'Dumbbell shoulder press': '05_dumbbell_shoulder_press',
    'Bicep curl': '06_bicep_curl',
    'Overhead tricep extension': '07_overhead_tricep_extension',
    'Bench dip': '08_bench_dip',
    'Push-up': '09_push_up',
    'Pull-up': '10_pull_up',
    'Barbell row': '11_bent_over_row',
    'Dumbbell lunge': '12_lunge',
    'Kettlebell swing': '13_kettlebell_swing',
    'Glute bridge': '14_glute_bridge',
    Crunch: '15_crunch',
    'Lying leg raise': '16_lying_leg_raise',
    'Mountain climber': '17_mountain_climber',
    'Calf raise': '18_calf_raise',
    'Goblet squat': '19_goblet_squat',
    'Romanian deadlift': '20_romanian_deadlift',
    'Good morning': '21_good_morning',
    'Hip thrust': '22_hip_thrust',
    'Jump squat': '23_jump_squat',
    'Bulgarian split squat': '24_bulgarian_split_squat',
    'Box step-up': '25_step_up',
    'Forearm plank': '26_forearm_plank',
    'Sit-up': '27_sit_up',
    Superman: '28_superman',
    'Skull crusher': '29_skull_crusher',
    'Dumbbell pullover': '30_dumbbell_pullover',
    'Incline dumbbell press': '31_incline_dumbbell_press',
    'Front raise': '32_front_raise',
    'Upright row': '33_upright_row',
    'Hammer curl': '34_hammer_curl',
    'Lat pulldown': '35_lat_pulldown',
    'Seated cable row': '36_seated_cable_row',
    'Leg extension': '37_leg_extension',
    'Lying leg curl': '38_lying_leg_curl',
    'High knees': '39_high_knees',
    'Bicycle crunch': '40_bicycle_crunch',
    'Wall sit': '41_wall_sit',
    'Inverted row': '42_inverted_row',
    'Front squat': '43_front_squat',
    'Push press': '44_push_press',
    'Thruster': '45_thruster',
    'Farmer carry': '46_farmers_carry',
    'Medicine ball slam': '47_medicine_ball_slam',
    'Power clean': '48_power_clean',
    'Kettlebell snatch': '49_kettlebell_snatch',
    'Box jump': '50_box_jump',
    'Broad jump': '51_broad_jump',
    'Burpee': '52_burpee',
    'Jumping lunge': '53_jumping_lunge',
    'Tuck jump': '54_tuck_jump',
    'Sled push': '55_sled_push',
    'Battle ropes': '56_battle_ropes',
    'Rower': '57_rowing_machine',
    'Jump rope': '58_jump_rope',
    'Bear crawl': '59_bear_crawl',
    'Hanging knee raise': '60_hanging_knee_raise',
    'Dead bug': '61_dead_bug',
    'Russian twist': '62_russian_twist',
    'Ab wheel rollout': '63_ab_wheel_rollout',
    'V-up': '64_v_up',
    'Parallel bar dip': '65_parallel_bar_dip',
    'Single-leg Romanian deadlift': '66_single_leg_rdl',
    'Wall balls': '67_wall_ball',
    'Sumo deadlift': '68_sumo_deadlift',
    'Trap bar deadlift': '69_trap_bar_deadlift',
    'Overhead squat': '70_overhead_squat',
    'Zercher squat': '71_zercher_squat',
    'Leg press': '72_leg_press',
    'Hack squat': '73_hack_squat',
    'Walking lunge': '74_walking_lunge',
    'Reverse lunge': '75_reverse_lunge',
    'Pistol squat': '76_pistol_squat',
    'Nordic hamstring curl': '77_nordic_hamstring_curl',
    'Incline bench press': '78_incline_bench_press',
    'Close-grip bench press': '79_close_grip_bench_press',
    'Dumbbell chest fly': '80_dumbbell_chest_fly',
    'Diamond push-up': '81_diamond_push_up',
    'Preacher curl': '82_preacher_curl',
    'Overhead press': '83_overhead_press',
    'Arnold press': '84_arnold_press',
    'Face pull': '85_face_pull',
    'Landmine press': '86_landmine_press',
    'Shrug': '87_shrug',
    'Pike push-up': '88_pike_push_up',
    'Handstand push-up': '89_handstand_push_up',
    'Single-arm dumbbell row': '90_single_arm_dumbbell_row',
    'Back extension': '91_back_extension',
    'Chin-up': '92_chin_up',
    'Pendlay row': '93_pendlay_row',
    'T-bar row': '94_t_bar_row',
    'Muscle-up': '95_muscle_up',
    'Hang clean': '96_hang_clean',
    'Snatch': '97_snatch',
    'Clean and jerk': '98_clean_and_jerk',
    'Turkish get-up': '99_turkish_get_up',
    'Suitcase carry': '100_suitcase_carry',
    'Burpee broad jump': '101_burpee_broad_jump',
    'Burpee pull-up': '102_burpee_pull_up',
    'Sandbag lunge': '103_sandbag_lunge',
    'Sandbag over shoulder': '104_sandbag_over_shoulder',
    'Devil press': '105_devil_press',
    'Man maker': '106_man_maker',
    'Dumbbell snatch': '107_dumbbell_snatch',
    'Kettlebell clean and press': '108_kettlebell_clean_and_press',
    'Double-unders': '109_double_unders',
    'Rope climb': '110_rope_climb',
    'Sled pull': '111_sled_pull',
    'Wall walk': '112_wall_walk',
    'Overhead lunge': '113_overhead_lunge',
    'Assault bike': '114_assault_bike',
    'Ski erg': '115_ski_erg',
    'Treadmill intervals': '116_treadmill_intervals',
    'Stationary bike': '117_stationary_bike',
    'Stair climber': '118_stair_climber',
    'Easy run': '119_easy_run',
    'Sprint intervals': '120_sprint_intervals',
    'Hill sprints': '121_hill_sprints',
    'Shuttle runs': '122_shuttle_runs',
    'Hanging leg raise': '123_hanging_leg_raise',
    'Toes-to-bar': '124_toes_to_bar',
    'Hollow body hold': '125_hollow_body_hold',
    'L-sit': '126_l_sit',
    'Bird dog': '127_bird_dog',
    'Bear plank': '128_bear_plank',
    "World's greatest stretch": '129_worlds_greatest_stretch',
    'Cat-cow': '130_cat_cow',
    'Ankle rocks': '131_ankle_rocks',
    'Downward dog': '132_downward_dog',
    'Cobra stretch': '133_cobra_stretch',
    "Child's pose": '134_childs_pose',
    'Pigeon stretch': '135_pigeon_stretch',
    'Couch stretch': '136_couch_stretch',
    'Half-kneeling hip flexor stretch': '137_half_kneeling_hip_flexor_stretch',
    'Open book thoracic rotation': '138_open_book_thoracic_rotation',
    'Deep squat hold': '139_deep_squat_hold',
    'Band shoulder dislocates': '140_band_shoulder_dislocates',
    'Standing hamstring stretch': '141_standing_hamstring_stretch',
    'Foam roll quads and back': '142_foam_roll_quads_and_back',
    'Tricep pushdown': '143_tricep_pushdown',
    'Jumping jacks': '144_jumping_jacks',
    'Lateral raise': '145_lateral_raise',
    'Rear delt fly': '146_rear_delt_fly',
    'Band pull-apart': '147_band_pull_apart',
    'Cable crossover': '148_cable_crossover',
    'Skater jumps': '149_skater_jumps',
    'Lateral bounds': '150_lateral_bounds',
    'Plank jacks': '151_plank_jacks',
    'Side plank': '152_side_plank',
    'Copenhagen plank': '153_copenhagen_plank',
    'Pallof press': '154_pallof_press',
    '90/90 hip switch': '155_90_90_hip_switch',
};

/** Well-known exercises added in version 10 (also merged into libraries saved before that). */
const FAMOUS: Row[] = [
    // Strength: big lifts and their variations
    ['Sumo deadlift', 'Strength', 'Glutes, adductors, back', 'Barbell', 5, '3', '80% 1RM', '3:00', 'Wide stance, knees out, chest up'],
    ['Trap bar deadlift', 'Strength', 'Quads, glutes, back', 'Trap bar', 4, '5', 'RPE 8', '2:30', 'Stand tall in the middle of the bar'],
    ['Single-leg Romanian deadlift', 'Strength', 'Hamstrings, glutes, balance', 'Dumbbell', 3, '8 / side', '16 kg', '1:00', 'Hips square, reach the back leg long'],
    ['Overhead squat', 'Strength', 'Legs, shoulders, core', 'Barbell', 4, '5', 'Light, RPE 6', '2:00', 'Push up into the bar, arms locked'],
    ['Zercher squat', 'Strength', 'Quads, upper back, core', 'Barbell', 3, '6', 'RPE 7', '2:00', 'Bar in the elbow crease, stay upright'],
    ['Leg press', 'Strength', 'Quads, glutes', 'Leg press machine', 4, '10', 'RPE 8', '1:30', 'Low back stays on the pad'],
    ['Hack squat', 'Strength', 'Quads', 'Hack squat machine', 4, '8', 'RPE 8', '1:30', 'Deep and controlled, no bouncing'],
    ['Walking lunge', 'Strength', 'Quads, glutes', 'Dumbbells', 3, '20 steps', '2 x 12 kg', '1:00', 'Long steps, torso tall'],
    ['Reverse lunge', 'Strength', 'Glutes, quads', 'Dumbbells', 3, '10 / side', '2 x 10 kg', '1:00', 'Step back softly, front knee steady'],
    ['Pistol squat', 'Strength', 'Quads, balance', 'Bodyweight', 3, '5 / side', 'Bodyweight', '1:30', 'Sit to a box first until it is smooth'],
    ['Nordic hamstring curl', 'Strength', 'Hamstrings', 'Partner or anchor', 3, '5', 'Bodyweight', '1:30', 'Lower as slowly as you can, hips straight'],
    ['Incline bench press', 'Strength', 'Upper chest, shoulders', 'Barbell', 4, '8', 'RPE 8', '2:00', 'Bench at 30 degrees, touch high on the chest'],
    ['Close-grip bench press', 'Strength', 'Triceps, chest', 'Barbell', 4, '8', 'RPE 7', '2:00', 'Hands shoulder width, elbows tucked'],
    ['Dumbbell chest fly', 'Strength', 'Chest', 'Dumbbells', 3, '12', '2 x 10 kg', '1:00', 'Soft elbows, open wide, hug a tree'],
    ['Cable crossover', 'Strength', 'Chest', 'Cable machine', 3, '12', 'RPE 8', '1:00', 'Slight lean, squeeze hands together'],
    ['Parallel bar dip', 'Strength', 'Chest, triceps', 'Dip bars', 4, '8', 'Bodyweight', '1:30', 'Shoulders down, lower to 90 degrees'],
    ['Push press', 'Strength', 'Shoulders, legs', 'Barbell', 4, '5', 'RPE 8', '2:00', 'Short dip, drive hard, press to lockout'],
    ['Arnold press', 'Strength', 'Shoulders', 'Dumbbells', 3, '10', '2 x 12 kg', '1:00', 'Rotate palms out as you press'],
    ['Lateral raise', 'Strength', 'Side delts', 'Dumbbells', 3, '15', '2 x 6 kg', '0:45', 'Lead with the elbows, stop at shoulder height'],
    ['Rear delt fly', 'Strength', 'Rear delts, upper back', 'Dumbbells', 3, '15', '2 x 5 kg', '0:45', 'Hinge forward, open the arms wide'],
    ['Face pull', 'Strength', 'Rear delts, rotator cuff', 'Cable or band', 3, '15', 'Light', '0:45', 'Pull to the eyes, thumbs back'],
    ['Landmine press', 'Strength', 'Shoulders, chest, core', 'Landmine', 3, '10 / side', 'RPE 7', '1:00', 'Press up and forward, ribs down'],
    ['Shrug', 'Strength', 'Traps', 'Dumbbells', 3, '15', '2 x 24 kg', '0:45', 'Straight up to the ears, pause'],
    ['Chin-up', 'Strength', 'Lats, biceps', 'Pull-up bar', 4, '6', 'Bodyweight', '1:30', 'Palms facing you, chest to the bar'],
    ['Pendlay row', 'Strength', 'Upper back, lats', 'Barbell', 4, '6', 'RPE 8', '1:30', 'Bar starts on the floor each rep, back flat'],
    ['T-bar row', 'Strength', 'Mid back, lats', 'Landmine', 4, '10', 'RPE 8', '1:30', 'Chest up, elbows close'],
    ['Preacher curl', 'Strength', 'Biceps', 'EZ bar', 3, '10', 'RPE 8', '1:00', 'Full stretch at the bottom, no swinging'],
    ['Tricep pushdown', 'Strength', 'Triceps', 'Cable machine', 3, '12', 'RPE 8', '0:45', 'Elbows pinned to your sides'],
    ['Diamond push-up', 'Strength', 'Triceps, chest', 'Bodyweight', 3, '10', 'Bodyweight', '1:00', 'Hands together under the chest'],
    ['Pike push-up', 'Strength', 'Shoulders, triceps', 'Bodyweight', 3, '8', 'Bodyweight', '1:00', 'Hips high, head to the floor between hands'],
    ['Handstand push-up', 'Strength', 'Shoulders, triceps', 'Wall', 4, '5', 'Bodyweight', '2:00', 'Head forms a triangle with the hands'],
    ['Muscle-up', 'Strength', 'Lats, chest, triceps', 'Pull-up bar or rings', 4, '3', 'Bodyweight', '2:00', 'Explosive pull, fast turnover'],
    ['Turkish get-up', 'Strength', 'Full body, shoulders', 'Kettlebell', 3, '3 / side', '12 kg', '1:00', 'Eyes on the bell the whole way'],
    ['Suitcase carry', 'Strength', 'Core, grip', 'Kettlebell', 3, '40 m / side', '24 kg', '1:00', 'Do not lean, shoulders level'],
    ['Power clean', 'Strength', 'Full body, power', 'Barbell', 5, '3', '70% 1RM', '2:00', 'Bar close, jump and shrug, fast elbows'],
    ['Hang clean', 'Strength', 'Full body, power', 'Barbell', 4, '3', 'RPE 7', '2:00', 'Start above the knees, hips snap'],
    ['Snatch', 'Strength', 'Full body, power', 'Barbell', 5, '2', 'Technique weight', '2:00', 'Wide grip, bar close, punch overhead'],
    ['Clean and jerk', 'Strength', 'Full body, power', 'Barbell', 5, '2', 'RPE 7', '2:30', 'Clean to the shoulders, dip, drive, split'],

    // Core
    ['Hanging leg raise', 'Mobility', 'Abs, hip flexors', 'Pull-up bar', 3, '10', 'Bodyweight', '1:00', 'No swinging, curl the pelvis up'],
    ['Toes-to-bar', 'Mobility', 'Abs, lats, grip', 'Pull-up bar', 3, '8', 'Bodyweight', '1:00', 'Push the bar away, kick up with straight legs'],
    ['Ab wheel rollout', 'Mobility', 'Abs, core', 'Ab wheel', 3, '8', 'Bodyweight', '1:00', 'Ribs down, only roll as far as you control'],
    ['Russian twist', 'Mobility', 'Obliques', 'Medicine ball', 3, '20', '4 kg', '0:45', 'Rotate from the ribs, not the arms'],
    ['Side plank', 'Mobility', 'Obliques, glutes', 'Bodyweight', 3, '30 s / side', 'Bodyweight', '0:30', 'Hips high, body in a straight line'],
    ['Hollow body hold', 'Mobility', 'Abs', 'Bodyweight', 3, '30 s', 'Bodyweight', '0:45', 'Low back glued to the floor'],
    ['L-sit', 'Mobility', 'Abs, hip flexors, triceps', 'Parallettes', 4, '15 s', 'Bodyweight', '1:00', 'Shoulders pushed down, legs straight'],
    ['Pallof press', 'Mobility', 'Core, anti-rotation', 'Cable or band', 3, '10 / side', 'Light', '0:45', 'Press out and resist the twist'],
    ['Bird dog', 'Mobility', 'Core, lower back', 'Bodyweight', 3, '8 / side', 'Bodyweight', '0:30', 'Reach long, hips stay level'],
    ['Bear plank', 'Mobility', 'Core, shoulders', 'Bodyweight', 3, '30 s', 'Bodyweight', '0:30', 'Knees one inch off the floor, back flat'],

    // Conditioning
    ['Battle ropes', 'Conditioning', 'Shoulders, core', 'Battle ropes', 6, '30 s on / 30 s off', 'Hard', '1:00', 'Athletic stance, waves from the shoulders'],
    ['Sprint intervals', 'Conditioning', 'Legs', 'Track or field', 8, '100 m', '90% effort', '1:30', 'Tall posture, drive the knees'],
    ['Hill sprints', 'Conditioning', 'Legs, glutes', 'Hill', 8, '15 s', 'Max effort', '1:30', 'Lean into the hill, walk back down'],
    ['Stair climber', 'Conditioning', 'Legs', 'Stair machine', 1, '15 min', 'Zone 3', '-', 'Do not lean on the rails'],
    ['Stationary bike', 'Conditioning', 'Legs', 'Bike', 1, '30 min', 'Zone 2', '-', 'Seat at hip height, steady cadence'],
    ['Jumping jacks', 'Conditioning', 'Full body', 'Bodyweight', 3, '45 s', 'Steady', '0:30', 'Light and quick on the toes'],
    ['Skater jumps', 'Conditioning', 'Legs, balance', 'Bodyweight', 3, '20', 'Bodyweight', '0:45', 'Leap sideways, stick each landing'],
    ['Tuck jump', 'Conditioning', 'Legs, power', 'Bodyweight', 3, '10', 'Bodyweight', '1:00', 'Knees to the chest, land soft'],
    ['Lateral bounds', 'Conditioning', 'Glutes, power', 'Bodyweight', 3, '8 / side', 'Bodyweight', '1:00', 'Push off hard, hold the landing'],
    ['Bear crawl', 'Conditioning', 'Full body, core', 'Bodyweight', 4, '20 m', 'Bodyweight', '0:45', 'Hips low and level, small steps'],
    ['Plank jacks', 'Conditioning', 'Core, shoulders', 'Bodyweight', 3, '30 s', 'Bodyweight', '0:30', 'Hips steady while the feet jump'],

    // Cross training
    ['Double-unders', 'Cross training', 'Calves, coordination', 'Jump rope', 5, '30', 'Bodyweight', '1:00', 'One higher jump, fast wrists'],
    ['Devil press', 'Cross training', 'Full body', 'Dumbbells', 4, '8', '2 x 12.5 kg', '1:30', 'Burpee, then swing both bells overhead'],
    ['Man maker', 'Cross training', 'Full body', 'Dumbbells', 3, '6', '2 x 10 kg', '1:30', 'Push-up, row each side, clean and press'],
    ['Dumbbell snatch', 'Cross training', 'Full body, power', 'Dumbbell', 4, '10 / side', '20 kg', '1:00', 'Hips drive the bell, punch overhead'],
    ['Kettlebell clean and press', 'Cross training', 'Shoulders, full body', 'Kettlebell', 4, '6 / side', '16 kg', '1:00', 'Bell rolls round the wrist, no banging'],
    ['Kettlebell snatch', 'Cross training', 'Full body, power', 'Kettlebell', 4, '10 / side', '16 kg', '1:00', 'Hike, high pull, punch through'],
    ['Medicine ball slam', 'Cross training', 'Core, lats', 'Slam ball', 4, '12', '8 kg', '0:45', 'Full reach overhead, slam with the whole body'],
    ['Rope climb', 'Cross training', 'Lats, grip', 'Climbing rope', 4, '1 climb', 'Bodyweight', '2:00', 'Pinch the rope with the feet, stand up'],
    ['Sled pull', 'Cross training', 'Back, legs', 'Sled and rope', 4, '25 m', '80 kg', '1:30', 'Low athletic stance, hand over hand'],
    ['Sandbag over shoulder', 'Cross training', 'Full body', 'Sandbag', 4, '10', '40 kg', '1:30', 'Lap the bag, extend hips, toss it over'],
    ['Wall walk', 'Cross training', 'Shoulders, core', 'Wall', 4, '3', 'Bodyweight', '1:30', 'Walk the hands in until the chest nears the wall'],
    ['Burpee pull-up', 'Cross training', 'Full body', 'Pull-up bar', 4, '6', 'Bodyweight', '1:30', 'Burpee, jump to the bar, chin over'],
    ['Overhead lunge', 'Cross training', 'Legs, shoulders, core', 'Plate', 3, '20 m', '15 kg plate', '1:00', 'Arms locked, ribs down'],

    // Mobility and stretching
    ['Downward dog', 'Mobility', 'Hamstrings, calves, shoulders', 'Yoga mat', 2, '45 s', 'Bodyweight', '-', 'Hips up and back, long spine'],
    ['Cobra stretch', 'Mobility', 'Abs, hip flexors, spine', 'Yoga mat', 2, '30 s', 'Bodyweight', '-', 'Shoulders away from the ears'],
    ["Child's pose", 'Mobility', 'Back, hips', 'Yoga mat', 2, '45 s', 'Bodyweight', '-', 'Sink the hips, breathe into the back'],
    ['Pigeon stretch', 'Mobility', 'Glutes, hips', 'Yoga mat', 2, '45 s / side', 'Bodyweight', '-', 'Square the hips, fold forward slowly'],
    ['Couch stretch', 'Mobility', 'Hip flexors, quads', 'Wall or bench', 2, '45 s / side', 'Bodyweight', '-', 'Squeeze the glute of the back leg'],
    ['Half-kneeling hip flexor stretch', 'Mobility', 'Hip flexors', 'Bodyweight', 2, '30 s / side', 'Bodyweight', '-', 'Tuck the pelvis, then shift forward'],
    ['Open book thoracic rotation', 'Mobility', 'Thoracic spine', 'Bodyweight', 2, '8 / side', 'Bodyweight', '-', 'Knees stacked, follow the hand with the eyes'],
    ['Deep squat hold', 'Mobility', 'Hips, ankles', 'Bodyweight', 3, '45 s', 'Bodyweight', '-', 'Heels down, elbows push the knees out'],
    ['Band shoulder dislocates', 'Mobility', 'Shoulders', 'Resistance band', 2, '12', 'Light band', '-', 'Straight arms, wide grip, slow'],
    ['Standing hamstring stretch', 'Mobility', 'Hamstrings', 'Bodyweight', 2, '30 s / side', 'Bodyweight', '-', 'Hinge with a flat back, toes up'],
    ['Foam roll quads and back', 'Mobility', 'Quads, upper back', 'Foam roller', 1, '5 min', 'Easy', '-', 'Slow passes, pause on tight spots'],
];

/** Exercises added with animations 48 to 62 (also merged into libraries saved before that). */
const EXTRA: Row[] = [
    ['Broad jump', 'Conditioning', 'Glutes, quads, power', 'Bodyweight', 4, '5', 'Bodyweight', '1:30', 'Swing the arms, jump far, stick the landing'],
    ['Jumping lunge', 'Conditioning', 'Quads, glutes, power', 'Bodyweight', 3, '10 / side', 'Bodyweight', '1:00', 'Switch legs in the air, land soft and low'],
    ['Hanging knee raise', 'Mobility', 'Abs, hip flexors, grip', 'Pull-up bar', 3, '12', 'Bodyweight', '1:00', 'No swinging, knees up to hip height'],
    ['V-up', 'Mobility', 'Abs, hip flexors', 'Bodyweight', 3, '12', 'Bodyweight', '0:45', 'Reach hands to toes, lower slowly with a flat back'],
];

/** Equipment groups for filtering, e.g. "Bodyweight only" or a home kit. Worked out from the equipment text. */
export const EQUIPMENT_GROUPS = ['Bodyweight', 'Dumbbells', 'Kettlebell', 'Barbell', 'Bands', 'Bars and rings', 'Machines and cardio', 'Other gear'] as const;
export type EquipmentGroup = (typeof EQUIPMENT_GROUPS)[number];
/** What most clients have at home. */
export const HOME_KIT: EquipmentGroup[] = ['Bodyweight', 'Dumbbells', 'Kettlebell', 'Bands'];
export const equipmentGroup = (equipment: string): EquipmentGroup => {
    const e = (equipment ?? '').trim().toLowerCase();
    if (!e || /^(bodyweight|none)\b/.test(e)) return 'Bodyweight';
    if (/machine|rower|ski erg|treadmill|bike|stair/.test(e)) return 'Machines and cardio';
    if (/cable|band/.test(e)) return 'Bands';
    if (/barbell|trap bar|ez bar|landmine|plate/.test(e)) return 'Barbell';
    if (/kettlebell/.test(e)) return 'Kettlebell';
    if (/dumbbell/.test(e)) return 'Dumbbells';
    if (/pull-up|rings|dip bar|parallette|climbing rope/.test(e)) return 'Bars and rings';
    if (/wall|yoga mat|hill|track|field|partner|cones|floor/.test(e)) return 'Bodyweight';
    return 'Other gear';
};

export const buildLibrary = (): LibraryExercise[] =>
    [...ROWS, ...FAMOUS, ...EXTRA].map(([name, category, muscles, equipment, sets, reps, load, rest, cues], i) => ({
        id: `lx-${i + 1}`,
        name,
        category,
        muscles,
        equipment,
        sets,
        reps,
        load,
        rest,
        cues,
        gif: ANIMATIONS[name],
    }));

/** A copy of a library exercise for a template or a client list, with its default sets and reps. */
export const fromLibrary = (l: LibraryExercise): Exercise => ({
    id: rid('ex'),
    libraryId: l.id,
    name: l.name,
    sets: l.sets,
    reps: l.reps,
    load: l.load,
    rest: l.rest,
});

export const newLibraryExercise = (name: string, category: Focus): LibraryExercise => ({
    id: rid('lx'),
    name,
    category,
    muscles: '',
    equipment: '',
    sets: 3,
    reps: '10',
    load: '',
    rest: '1:00',
    cues: '',
});

const PROGRAMS: Record<string, string[]> = {
    'c-1': ['Goblet squat', 'Push-up', 'Glute bridge', 'Forearm plank', 'Mountain climber'],
    'c-2': ['Conventional deadlift', 'Romanian deadlift', 'Barbell row', 'Back extension'],
    'c-3': ['Sled push', 'Wall balls', 'Treadmill intervals', 'Farmer carry'],
    'c-4': ['Goblet squat', 'Hip thrust', 'Glute bridge', 'Superman', 'Band pull-apart'],
    'c-5': ['Kettlebell swing', 'Box step-up', 'Dumbbell lunge', 'Bicycle crunch'],
    'c-6': ['Shuttle runs', 'Box jump', 'Assault bike', 'Copenhagen plank'],
};

export const seedProgram = (clientId: string, library: LibraryExercise[]): Exercise[] =>
    (PROGRAMS[clientId] ?? [])
        .map((n) => library.find((l) => l.name === n))
        .filter((l): l is LibraryExercise => !!l)
        .map(fromLibrary);

/**
 * Bring a saved library up to date with the animations: link animations to exercises that match by
 * name, and add the exercises that came with the animations if they are missing.
 */
/** Adds the well-known exercises to a saved library that doesn't have them yet (by name). */
/** Adds the exercises that came with animations 48 to 62, if a saved library doesn't have them yet. */
export const addExtra = (library: LibraryExercise[]): LibraryExercise[] => {
    const have = new Set(library.map((l) => l.name.toLowerCase()));
    const want = new Set(EXTRA.map((r) => r[0].toLowerCase()));
    return [...library, ...buildLibrary().filter((f) => want.has(f.name.toLowerCase()) && !have.has(f.name.toLowerCase())).map((f) => ({ ...f, id: rid('lx') }))];
};

export const addFamous = (library: LibraryExercise[]): LibraryExercise[] => {
    const have = new Set(library.map((l) => l.name.toLowerCase()));
    const want = new Set(FAMOUS.map((r) => r[0].toLowerCase()));
    const added = buildLibrary()
        .filter((f) => want.has(f.name.toLowerCase()) && !have.has(f.name.toLowerCase()))
        .map((f) => ({ ...f, id: rid('lx') }));
    return [...library, ...added];
};

/** Links animations to saved library entries that have none yet, matched by name (never replaces Navin's choice). */
export const linkAnimations = (library: LibraryExercise[]): LibraryExercise[] =>
    library.map((l) => {
        if (l.gif) return l;
        const key = Object.keys(ANIMATIONS).find((k) => k.toLowerCase() === l.name.trim().toLowerCase());
        return key ? { ...l, gif: ANIMATIONS[key] } : l;
    });

export const addAnimations = (library: LibraryExercise[]): LibraryExercise[] => {
    const fresh = buildLibrary();
    const have = new Set(library.map((l) => l.name.toLowerCase()));
    const linked = library.map((l) => {
        if (l.gif) return l;
        const match = fresh.find((f) => f.name.toLowerCase() === l.name.toLowerCase());
        return match?.gif ? { ...l, gif: match.gif } : l;
    });
    const added = fresh.filter((f) => !have.has(f.name.toLowerCase())).map((f) => ({ ...f, id: rid('lx') }));
    return [...linked, ...added];
};
