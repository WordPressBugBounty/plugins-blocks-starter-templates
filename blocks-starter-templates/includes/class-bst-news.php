<?php
/**
 * New templates: after an update of the plugin (or a newer PRO library list) the admin sees which templates were
 * added, with small previews, and the template window marks new items.
 *
 * - The site remembers the templates it has seen (option bst_seen_templates). On the first run every template counts
 *   as seen, so a fresh install shows no notice.
 * - A notice lists the templates that are not seen yet (newest first, up to four previews) on the Dashboard, the
 *   Plugins screen and the Starter Templates screens. New PRO templates alone are shown only on the Starter Templates
 *   screens. Dismissing it, or opening the new templates, marks them as seen.
 * - "New" in the template window: items added in the last 30 days ("added" date of the library lists).
 *
 * @package BlocksStarterTemplates
 */

defined( 'ABSPATH' ) || exit;

/**
 * New templates notice and "New" marks.
 */
class BST_News {

	const OPTION   = 'bst_seen_templates';
	const NEW_DAYS = 30;
	const SHOWN    = 4;

	/**
	 * Hooks.
	 */
	public static function init() {
		add_action( 'admin_init', array( __CLASS__, 'first_run' ) );
		add_action( 'admin_notices', array( __CLASS__, 'notice' ) );
		add_action( 'wp_ajax_bst_seen_templates', array( __CLASS__, 'ajax_seen' ) );
		add_action( 'load-toplevel_page_' . BST_Admin::SLUG, array( __CLASS__, 'opened' ) );
		add_action( 'load-starter-templates_page_' . BST_Admin::SLUG . '-import', array( __CLASS__, 'opened' ) );
	}

	/**
	 * Whether an item (template or section) was added in the last 30 days.
	 *
	 * @param array $item Normalized item with "added".
	 * @return bool
	 */
	public static function is_new( $item ) {
		$added = ! empty( $item['added'] ) ? strtotime( $item['added'] . ' 00:00:00 UTC' ) : false;
		return $added && $added > time() - self::NEW_DAYS * DAY_IN_SECONDS && $added <= time() + DAY_IN_SECONDS;
	}

	/**
	 * IDs of the templates the site has seen; null before the first run.
	 *
	 * @return string[]|null
	 */
	private static function seen() {
		$seen = get_option( self::OPTION, null );
		return is_array( $seen ) ? $seen : null;
	}

	/**
	 * Marks every current template as seen.
	 */
	public static function mark_seen() {
		update_option( self::OPTION, array_keys( BST_Library::all() ), false );
	}

	/**
	 * On the first admin page after the install, everything there is counts as seen.
	 */
	public static function first_run() {
		if ( null === self::seen() && current_user_can( 'edit_posts' ) ) {
			self::mark_seen();
		}
	}

	/**
	 * Templates not seen yet, newest first.
	 *
	 * @return array Normalized templates.
	 */
	public static function unseen() {
		$seen = self::seen();
		if ( null === $seen ) {
			return array();
		}
		$list = array_values( array_diff_key( BST_Library::all(), array_flip( $seen ) ) );
		usort(
			$list,
			static function ( $a, $b ) {
				return strcmp( $b['added'], $a['added'] );
			}
		);
		return $list;
	}

	/**
	 * Opening the Templates screen with the new templates (?bst_new=1) marks them as seen.
	 */
	public static function opened() {
		if ( isset( $_GET['bst_new'] ) && current_user_can( 'edit_posts' ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only marks the notice as read.
			self::mark_seen();
		}
	}

	/**
	 * The notice.
	 */
	public static function notice() {
		if ( ! current_user_can( 'edit_posts' ) ) {
			return;
		}
		$screen = get_current_screen();
		$own    = $screen && false !== strpos( (string) $screen->id, BST_Admin::SLUG );
		if ( ! $screen || ( ! $own && ! in_array( $screen->id, array( 'dashboard', 'plugins' ), true ) ) ) {
			return;
		}
		$new = self::unseen();
		if ( ! $own ) {
			// Outside the plugin's screens only free templates are news (no advertising for PRO on the Dashboard).
			$new = array_values(
				array_filter(
					$new,
					static function ( $t ) {
						return ! $t['premium'];
					}
				)
			);
		}
		if ( ! $new ) {
			return;
		}
		$url  = admin_url( 'admin.php?page=' . BST_Admin::SLUG . '-import&bst_new=1' );
		$more = count( $new ) - self::SHOWN;
		?>
		<div class="notice notice-info is-dismissible bst-news" data-nonce="<?php echo esc_attr( wp_create_nonce( 'bst_seen_templates' ) ); ?>">
			<p class="bst-news__title">
				<strong>
					<?php
					/* translators: %d: number of new templates. */
					echo esc_html( sprintf( _n( '%d new starter template', '%d new starter templates', count( $new ), 'blocks-starter-templates' ), count( $new ) ) );
					?>
				</strong>
				– <?php esc_html_e( 'complete websites you can import in one click.', 'blocks-starter-templates' ); ?>
			</p>
			<ul class="bst-news__list">
				<?php foreach ( array_slice( $new, 0, self::SHOWN ) as $t ) : ?>
					<?php $set = '' !== $t['image'] ? BST_Previews::get( $t['image'] ) : null; ?>
					<li>
						<a href="<?php echo esc_url( $url ); ?>">
							<span class="bst-news__img">
								<?php if ( $set ) : ?>
									<img src="<?php echo esc_url( $set['src'] ); ?>" alt="" loading="lazy" decoding="async" width="150" height="112">
								<?php endif; ?>
								<?php if ( $t['premium'] ) : ?>
									<span class="bst-news__pro"><?php esc_html_e( 'PRO', 'blocks-starter-templates' ); ?></span>
								<?php endif; ?>
							</span>
							<span class="bst-news__name"><?php echo esc_html( $t['name'] ); ?></span>
						</a>
					</li>
				<?php endforeach; ?>
				<?php if ( $more > 0 ) : ?>
					<li class="bst-news__more">
						<a href="<?php echo esc_url( $url ); ?>">
							<?php
							/* translators: %d: number of further new templates. */
							echo esc_html( sprintf( __( '+%d more', 'blocks-starter-templates' ), $more ) );
							?>
						</a>
					</li>
				<?php endif; ?>
			</ul>
			<p><a class="button button-primary" href="<?php echo esc_url( $url ); ?>"><?php esc_html_e( 'See the new templates', 'blocks-starter-templates' ); ?></a></p>
		</div>
		<style>
			.bst-news__title { font-size: 14px; }
			.bst-news__list { display: flex; flex-wrap: wrap; gap: 12px; margin: 10px 0 4px; }
			.bst-news__list li { margin: 0; }
			.bst-news .bst-news__list a { display: block; width: 150px; color: inherit; text-decoration: none; box-shadow: none; }
			.bst-news__img { position: relative; display: block; width: 150px; height: 112px; overflow: hidden; border-radius: 6px; background: #f0f0f1; box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.08); }
			.bst-news__img img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: top; }
			.bst-news__pro { position: absolute; top: 6px; left: 6px; padding: 1px 6px; border-radius: 8px; background: #f59e0b; color: #451a03; font-size: 10px; font-weight: 700; }
			.bst-news__name { display: block; margin-top: 6px; font-weight: 600; }
			.bst-news .bst-news__more a { display: flex; align-items: center; justify-content: center; height: 112px; border-radius: 6px; background: #f6f7f7; font-size: 15px; font-weight: 600; text-align: center; }
		</style>
		<script>
			( function () {
				var notice = document.querySelector( '.bst-news' );
				if ( ! notice ) {
					return;
				}
				// The close button (added by WordPress) marks the templates as seen.
				notice.addEventListener( 'click', function ( event ) {
					if ( event.target.closest( '.notice-dismiss' ) ) {
						var body = new FormData();
						body.append( 'action', 'bst_seen_templates' );
						body.append( '_ajax_nonce', notice.getAttribute( 'data-nonce' ) );
						fetch( window.ajaxurl || '<?php echo esc_js( admin_url( 'admin-ajax.php' ) ); ?>', { method: 'POST', credentials: 'same-origin', body: body } );
					}
				} );
			} )();
		</script>
		<?php
	}

	/**
	 * The notice was closed.
	 */
	public static function ajax_seen() {
		check_ajax_referer( 'bst_seen_templates' );
		if ( ! current_user_can( 'edit_posts' ) ) {
			wp_send_json_error( null, 403 );
		}
		self::mark_seen();
		wp_send_json_success();
	}
}
