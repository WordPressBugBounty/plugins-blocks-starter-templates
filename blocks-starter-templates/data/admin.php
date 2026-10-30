<?php
/**
 * Content of the admin pages: addresses and the guides.
 *
 * @package BlocksStarterTemplates
 */

defined( 'ABSPATH' ) || exit;

$docs = 'https://wp-fse.com/docs/blocks-starter-templates/';

return array(
	'urls'   => array(
		'site'    => 'https://wp-fse.com/',
		'demos'   => 'https://wp-fse.com/#templates',
		'docs'    => $docs,
		'pricing' => 'https://wp-fse.com/starter-templates-pro/',
		'support' => 'https://wordpress.org/support/plugin/blocks-starter-templates/',
		'review'  => 'https://wordpress.org/support/plugin/blocks-starter-templates/reviews/#new-post',
		'contact' => 'https://wp-fse.com/contact/',
	),
	'guides' => array(
		array(
			'title' => __( 'Getting started', 'blocks-starter-templates' ),
			'icon'  => 'flag',
			'links' => array(
				array( __( 'Import a whole website', 'blocks-starter-templates' ), $docs . 'getting-started/import-website/' ),
				array( __( 'Insert a section into a page', 'blocks-starter-templates' ), $docs . 'getting-started/insert-section/' ),
				array( __( 'Header and footer of templates', 'blocks-starter-templates' ), $docs . 'getting-started/header-footer/' ),
				array( __( 'Choose a block theme', 'blocks-starter-templates' ), $docs . 'getting-started/block-themes/' ),
			),
		),
		array(
			'title' => __( 'Export and import', 'blocks-starter-templates' ),
			'icon'  => 'export',
			'links' => array(
				array( __( 'Export a page as JSON', 'blocks-starter-templates' ), $docs . 'export-import/export-json/' ),
				array( __( 'Import a JSON or ZIP file', 'blocks-starter-templates' ), $docs . 'export-import/import-file/' ),
			),
		),
		array(
			'title' => __( 'Templates with WooCommerce', 'blocks-starter-templates' ),
			'icon'  => 'cart',
			'links' => array(
				array( __( 'Store templates and your products', 'blocks-starter-templates' ), $docs . 'templates/woocommerce-templates/' ),
				array( __( 'Images and the Media Library', 'blocks-starter-templates' ), $docs . 'templates/images/' ),
			),
		),
		array(
			'title' => __( 'Help', 'blocks-starter-templates' ),
			'icon'  => 'help',
			'links' => array(
				array( __( 'Frequently asked questions', 'blocks-starter-templates' ), $docs . 'faq/' ),
				array( __( 'Support forum on WordPress.org', 'blocks-starter-templates' ), 'https://wordpress.org/support/plugin/blocks-starter-templates/' ),
			),
		),
	),
);
