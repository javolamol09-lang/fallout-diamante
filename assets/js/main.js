
async function cargarPersonajes() {
  const { data, error } = await supabase
    .from('personajes')
    .select('*')
    .order('id', { ascending: true });

  if (error) {

    console.error('Error conectando con Supabase:', error.message);
    return;
  }

  console.log('Personajes cargados desde Supabase:', data);
}

cargarPersonajes();

