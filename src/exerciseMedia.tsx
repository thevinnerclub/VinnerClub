// Exercise animations: short looping videos in public/exercises/video (WebM, MP4 for Safari). Small stills
// in public/exercises/thumbs, also shown when a video can't play. Lists show the still and play the animation on hover or tap.
import { isScrolling, useOnScreen, usePlaySlot, useScrolling } from './mediaControl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Exercise } from './data';
import type { LibraryExercise } from './exerciseLibrary';
import { Icon, Modal } from './ui';

const base = import.meta.env.BASE_URL || '/';
export const thumbUrl = (file: string) => `${base}exercises/thumbs/${file}.jpg`;
export const videoUrl = (file: string, ext: 'webm' | 'mp4') => `${base}exercises/video/${file}.${ext}`;

let webmOk: boolean | null = null;
/** The video this browser plays best (WebM is smaller; Safari gets MP4). */
export const bestVideoUrl = (file: string) => {
    if (webmOk === null) {
        try {
            webmOk = !!document.createElement('video').canPlayType('video/webm; codecs="vp9"');
        } catch {
            webmOk = false;
        }
    }
    return videoUrl(file, webmOk ? 'webm' : 'mp4');
};
/** Start downloading an animation before it is shown (e.g. the next exercise). */
const warm = new Map<string, HTMLVideoElement>();
export const preloadAnim = (file: string) => {
    if (warm.has(file)) return;
    try {
        const v = document.createElement('video');
        v.preload = 'auto';
        v.muted = true;
        v.src = bestVideoUrl(file);
        warm.set(file, v);
        if (warm.size > 6) warm.delete(warm.keys().next().value as string);
    } catch {
        // fine without it
    }
};

export const ANIMATION_FILES = [
    '01_barbell_back_squat', '02_deadlift', '03_barbell_bench_press', '04_dumbbell_bench_press', '05_dumbbell_shoulder_press',
    '06_bicep_curl', '07_overhead_tricep_extension', '08_bench_dip', '09_push_up', '10_pull_up', '11_bent_over_row', '12_lunge',
    '13_kettlebell_swing', '14_glute_bridge', '15_crunch', '16_lying_leg_raise', '17_mountain_climber', '18_calf_raise',
    '19_goblet_squat', '20_romanian_deadlift', '21_good_morning', '22_hip_thrust', '23_jump_squat', '24_bulgarian_split_squat',
    '25_step_up', '26_forearm_plank', '27_sit_up', '28_superman', '29_skull_crusher', '30_dumbbell_pullover',
    '31_incline_dumbbell_press', '32_front_raise', '33_upright_row', '34_hammer_curl', '35_lat_pulldown', '36_seated_cable_row',
    '37_leg_extension', '38_lying_leg_curl', '39_high_knees', '40_bicycle_crunch', '41_wall_sit', '42_inverted_row',
    '43_front_squat', '44_push_press', '45_thruster', '46_farmers_carry', '47_medicine_ball_slam',
    '48_power_clean', '49_kettlebell_snatch', '50_box_jump', '51_broad_jump', '52_burpee', '53_jumping_lunge', '54_tuck_jump', '55_sled_push', '56_battle_ropes', '57_rowing_machine', '58_jump_rope', '59_bear_crawl', '60_hanging_knee_raise', '61_dead_bug', '62_russian_twist',
    '63_ab_wheel_rollout', '64_v_up', '65_parallel_bar_dip', '66_single_leg_rdl', '67_wall_ball', '68_sumo_deadlift', '69_trap_bar_deadlift', '70_overhead_squat', '71_zercher_squat', '72_leg_press', '73_hack_squat', '74_walking_lunge', '75_reverse_lunge', '76_pistol_squat', '77_nordic_hamstring_curl', '78_incline_bench_press', '79_close_grip_bench_press', '80_dumbbell_chest_fly', '81_diamond_push_up', '82_preacher_curl', '83_overhead_press', '84_arnold_press', '85_face_pull', '86_landmine_press', '87_shrug', '88_pike_push_up', '89_handstand_push_up', '90_single_arm_dumbbell_row', '91_back_extension', '92_chin_up', '93_pendlay_row', '94_t_bar_row', '95_muscle_up', '96_hang_clean', '97_snatch', '98_clean_and_jerk', '99_turkish_get_up', '100_suitcase_carry', '101_burpee_broad_jump', '102_burpee_pull_up', '103_sandbag_lunge', '104_sandbag_over_shoulder', '105_devil_press', '106_man_maker', '107_dumbbell_snatch', '108_kettlebell_clean_and_press', '109_double_unders', '110_rope_climb', '111_sled_pull', '112_wall_walk',
    '113_overhead_lunge', '114_assault_bike', '115_ski_erg', '116_treadmill_intervals', '117_stationary_bike', '118_stair_climber', '119_easy_run', '120_sprint_intervals', '121_hill_sprints', '122_shuttle_runs', '123_hanging_leg_raise', '124_toes_to_bar', '125_hollow_body_hold', '126_l_sit', '127_bird_dog', '128_bear_plank', '129_worlds_greatest_stretch', '130_cat_cow', '131_ankle_rocks', '132_downward_dog',
    '133_cobra_stretch', '134_childs_pose', '135_pigeon_stretch', '136_couch_stretch', '137_half_kneeling_hip_flexor_stretch', '138_open_book_thoracic_rotation', '139_deep_squat_hold', '140_band_shoulder_dislocates', '141_standing_hamstring_stretch', '142_foam_roll_quads_and_back', '143_tricep_pushdown', '144_jumping_jacks', '145_lateral_raise', '146_rear_delt_fly', '147_band_pull_apart', '148_cable_crossover', '149_skater_jumps', '150_lateral_bounds', '151_plank_jacks', '152_side_plank', '153_copenhagen_plank', '154_pallof_press', '155_90_90_hip_switch',
];

export const animationLabel = (file: string) => {
    const words = file.replace(/^\d+_/, '').split('_').join(' ');
    return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The animation for an exercise in a template or client list: by its library entry, else by name. */
export const mediaFor = (library: LibraryExercise[], e: Pick<Exercise, 'libraryId' | 'name'>): string | undefined => {
    const byId = e.libraryId ? library.find((l) => l.id === e.libraryId) : undefined;
    if (byId?.gif) return byId.gif;
    const n = e.name.trim().toLowerCase();
    return library.find((l) => l.gif && l.name.toLowerCase() === n)?.gif;
};

const reducedMotion = () => {
    try {
        return (document.documentElement.classList.contains('vinner-nomotion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch {
        return false;
    }
};

/**
 * Square exercise animation, cropped to the figure (the animations carry their own title and cue bar,
 * which are too small to read in a thumbnail). play: always | hover (still until hovered) | never.
 */
// Touch screens have no hover: there, "hover" pictures play while they are mostly on screen.
const noHover = (() => {
    try {
        return window.matchMedia('(hover: none)').matches;
    } catch {
        return false;
    }
})();

const slowNet = () => {
    const c = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    return !!c && (!!c.saveData || /(^|-)2g|3g/.test(c.effectiveType ?? ''));
};

/**
 * One exercise animation: a muted, looping, inline video with the still as its poster.
 * Shows the still when the video can't play or motion is off.
 */
export const ExerciseAnim = ({ file, alt = '', className, still, paused }: { file: string; alt?: string; className?: string; still?: boolean; paused?: boolean }) => {
    const vref = useRef<HTMLVideoElement | null>(null);
    useEffect(() => {
        const v = vref.current;
        if (!v) return;
        if (paused) v.pause();
        else if (v.paused) void v.play().catch(() => undefined);
    }, [paused]);
    const [failed, setFailed] = useState(false);
    useEffect(() => setFailed(false), [file]);
    if (still || failed || reducedMotion()) return <img className={className} src={thumbUrl(file)} alt={alt} decoding="async" draggable={false} />;
    return (
        <video
            key={file}
            className={className}
            poster={thumbUrl(file)}
            autoPlay={!paused}
            muted
            loop
            playsInline
            preload={paused ? 'metadata' : 'auto'}
            disablePictureInPicture
            aria-label={alt || undefined}
            aria-hidden={alt ? undefined : true}
            ref={(v) => {
                vref.current = v;
                // iOS only autoplays when muted is set as a property before play()
                if (!v) return;
                v.muted = true;
                if (v.paused && !paused) void v.play().catch(() => undefined);
            }}
        >
            <source src={videoUrl(file, 'webm')} type='video/webm; codecs="vp9"' />
            <source src={videoUrl(file, 'mp4')} type="video/mp4" onError={() => setFailed(true)} />
        </video>
    );
};

export const ExerciseMedia = ({
    file,
    name,
    size = 56,
    play = 'hover',
    onOpen,
}: {
    file?: string;
    name: string;
    size?: number;
    play?: 'always' | 'hover' | 'never';
    onOpen?: () => void;
}) => {
    const [hover, setHover] = useState(false);
    const [box, onScreen] = useOnScreen<HTMLElement>();
    const scrolling = useScrolling();
    // Phones play an animation when it is on screen, except on data saver or a slow connection (tap to watch instead)
    const watch = noHover && play === 'hover' && !!file && !slowNet();
    const wanted = !!file && !reducedMotion() && onScreen && (play === 'always' || (play === 'hover' && (hover || watch)));
    // Nothing new starts while the page scrolls; a running animation just pauses
    const [started, setStarted] = useState(false);
    useEffect(() => {
        if (!wanted) setStarted(false);
        else if (!scrolling) setStarted(true);
    }, [wanted, scrolling]);
    const slot = usePlaySlot(started);
    if (!file)
        return (
            <span className="exmedia none" style={{ width: size, height: size }} aria-hidden>
                <Icon name="dumbbell" size={Math.max(14, Math.round(size * 0.42))} />
            </span>
        );
    const animate = started && slot;
    const img = animate ? <ExerciseAnim file={file} paused={scrolling} /> : <img src={thumbUrl(file)} alt="" loading="lazy" decoding="async" draggable={false} />;
    const common = {
        className: 'exmedia',
        style: { width: size, height: size },
        ref: (el: HTMLElement | null) => {
            box.current = el;
        },
        // the pointer passing over cards during a scroll doesn't count as hovering
        onMouseEnter: () => !isScrolling() && setHover(true),
        onMouseLeave: () => setHover(false),
    };
    if (onOpen)
        return (
            <button
                type="button"
                {...common}
                aria-label={`Watch how to do ${name}`}
                onClick={(e) => {
                    e.stopPropagation();
                    onOpen();
                }}
                onFocus={() => setHover(true)}
                onBlur={() => setHover(false)}
            >
                {img}
                {size >= 44 && (
                    <span className="explay" aria-hidden>
                        <Icon name="play" size={10} />
                    </span>
                )}
            </button>
        );
    return (
        <span {...common} role="img" aria-label={`${name} demonstration`}>
            {img}
        </span>
    );
};

/** Full-size animation with the exercise details. */
export const ExerciseViewer = ({
    name,
    file,
    facts,
    prescription,
    cues,
    onClose,
    actions,
}: {
    name: string;
    file?: string;
    facts?: string;
    prescription?: string;
    cues?: string;
    onClose: () => void;
    actions?: ReactNode;
}) => (
    <Modal
        title={name}
        onClose={onClose}
        footer={
            <>
                {actions}
                <button className="btn primary" onClick={onClose} autoFocus>
                    Done
                </button>
            </>
        }
    >
        <div className="exviewer">
            {file ? <ExerciseAnim file={file} alt={`${name} demonstration`} /> : <div className="empty">No animation for this exercise yet.</div>}
            {facts && <div className="muted" style={{ fontSize: 13, marginTop: 12, textAlign: 'center' }}>{facts}</div>}
            {prescription && (
                <div className="num" style={{ textAlign: 'center', fontWeight: 650, marginTop: 6 }}>
                    {prescription}
                </div>
            )}
            {cues && <p style={{ textAlign: 'center', margin: '8px 0 0' }}>{cues}</p>}
        </div>
    </Modal>
);

export const prescriptionText = (e: { sets: number; reps: string; load: string; rest: string }) =>
    [`${e.sets} x ${e.reps}`, e.load, e.rest && e.rest !== '-' ? `rest ${e.rest}` : ''].filter(Boolean).join(' · ');
