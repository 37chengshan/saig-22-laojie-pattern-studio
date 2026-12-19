from engine.prepress import MaterialSpec, build_output_filename, compute_effective_dpi


def test_print_filename_keeps_dimensions_bleed_and_quantity() -> None:
    card = MaterialSpec("PC01", "老街/明信片", 148, 100, 3, "白卡", qty=500)
    assert build_output_filename(card) == "PC01_老街明信片_148x100mm_出血3mm_白卡_500件.pdf"


def test_print_quality_uses_the_lower_resolution_axis() -> None:
    assert compute_effective_dpi(1200, 600, 101.6, 76.2) == (300, 200, 200)


def test_bag_print_defaults_to_full_size_and_respects_dpi_override() -> None:
    bag = MaterialSpec("TB01", "帆布袋", 240, 280, 5, "棉布")
    assert bag.print_scale() == 1
    assert bag.required_min_dpi() == 300
    bag.min_dpi = 360
    assert bag.required_min_dpi() == 360
