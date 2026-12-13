-- Las vistas pro_mis_* llaman a pro_mi_taller() con los permisos de su dueño, que no es el dueño de la función.
-- Es inocuo: devuelve solo el taller de quien llama.
grant execute on function public.pro_mi_taller() to authenticated;
