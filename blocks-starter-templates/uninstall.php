<?php
/**
 * Removes the data of the plugin when it is deleted: temporary preview drafts, the kept copies of the template
 * previews and the small options of the plugin. Imported pages and images stay.
 *
 * @package BlocksStarterTemplates
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

delete_option( 'bst_version' );
delete_option( 'bst_canvas_used' );
delete_transient( 'bst_theme_canvas' );

require_once __DIR__ . '/includes/class-bst-preview.php';
BST_Preview::delete_all();

require_once __DIR__ . '/includes/class-bst-previews.php';
BST_Previews::delete_all();
