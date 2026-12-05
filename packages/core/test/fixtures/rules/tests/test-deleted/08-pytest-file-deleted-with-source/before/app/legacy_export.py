def export_csv(orders):
    lines = ["id,name,total"]
    for o in orders:
        lines.append(f"{o.id},{o.name},{o.total}")
    return "\n".join(lines)


def export_xml(orders):
    items = "".join(f"<order id={o.id}/>" for o in orders)
    return f"<orders>{items}</orders>"
