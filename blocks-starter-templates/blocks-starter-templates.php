<?php
/**
 * Plugin Name:       Blocks Starter Templates – Block Templates & Patterns
 * Plugin URI:        https://wp-fse.com/
 * Description:       Starter templates and page sections for the block editor. Import a whole website or one section with one click, export and import pages as JSON.
 * Version:           2.0.1
 * Author:            Blocks WP
 * Author URI:        https://wp-fse.com/
 * Requires at least: 6.7
 * Requires PHP:      7.4
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       blocks-starter-templates
 * Domain Path:       /languages
 *
 * @package BlocksStarterTemplates
 */

defined( 'ABSPATH' ) || exit;

define( 'BST_VERSION', '2.0.1' );
define( 'BST_PATH', plugin_dir_path( __FILE__ ) );
define( 'BST_URL', plugin_dir_url( __FILE__ ) );
define( 'BST_FILE', __FILE__ );

require_once BST_PATH . 'includes/class-bst-plugin.php';
require_once BST_PATH . 'includes/class-bst-license.php';
require_once BST_PATH . 'includes/class-bst-library.php';
require_once BST_PATH . 'includes/class-bst-installer.php';
require_once BST_PATH . 'includes/class-bst-media.php';
require_once BST_PATH . 'includes/class-bst-previews.php';
require_once BST_PATH . 'includes/class-bst-ids.php';
require_once BST_PATH . 'includes/class-bst-preview.php';
require_once BST_PATH . 'includes/class-bst-rest.php';
require_once BST_PATH . 'includes/class-bst-files.php';
require_once BST_PATH . 'includes/class-bst-editor.php';
require_once BST_PATH . 'includes/class-bst-canvas.php';
require_once BST_PATH . 'includes/class-bst-admin.php';
require_once BST_PATH . 'includes/class-bst-news.php';
require_once BST_PATH . 'includes/class-bst-remote.php';

// After activation the next admin page is Templates Import (once, see BST_Admin::activation_redirect()).
register_activation_hook( __FILE__, array( 'BST_Admin', 'activated' ) );

add_action(
	'init',
	static function () {
		load_plugin_textdomain( 'blocks-starter-templates', false, dirname( plugin_basename( __FILE__ ) ) . '/languages' );
	},
	0
);

add_action(
	'plugins_loaded',
	static function () {
		BST_Plugin::init();
		BST_Remote::init();
		BST_REST::init();
		BST_Previews::init();
		BST_Files::init();
		BST_Preview::init();
		BST_Editor::init();
		BST_Canvas::init();

		if ( is_admin() ) {
			BST_Admin::init();
			BST_News::init();
		}
	}
);
