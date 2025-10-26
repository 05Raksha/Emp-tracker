import React, {useEffect, useState, useRef} from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';
import { GoogleMap, Marker, useLoadScript } from '@react-google-maps/api';
import Chart from 'chart.js/auto';
import './styles.css';

const API = process.env.REACT_APP_API_URL || 'http://localhost:4000';

export default function App(){
  const [employees, setEmployees] = useState([]);
  const [query, setQuery] = useState('');
  const [dept, setDept] = useState('All');
  const [status, setStatus] = useState('All');
  const [selected, setSelected] = useState(null);
  const [view, setView] = useState('map'); // map or table
  const [showAdd, setShowAdd] = useState(false);
  const socketRef = useRef();
  const mapRef = useRef();
  const deptChartRef = useRef();
  const activityChartRef = useRef();

  const { isLoaded } = useLoadScript({ googleMapsApiKey: process.env.REACT_APP_GOOGLE_MAPS_API_KEY || '' });

  useEffect(()=> { fetchEmployees(); socketConnect(); return ()=> { if(socketRef.current) socketRef.current.disconnect(); } }, []);

  async function fetchEmployees(){
    const res = await axios.get(`${API}/api/employees`);
    setEmployees(res.data);
  }

  function socketConnect(){
    socketRef.current = io(API);
    socketRef.current.on('connect', ()=> console.log('socket connected'));
    socketRef.current.on('location_update', (emp)=> updateEmployee(emp));
    socketRef.current.on('employee_added', (emp)=> setEmployees(prev=> [emp, ...prev]));
    socketRef.current.on('employee_updated', (emp)=> updateEmployee(emp));
    socketRef.current.on('employee_deleted', ({id})=> setEmployees(prev=> prev.filter(e=> e.id !== id)));
  }

  function updateEmployee(emp){
    setEmployees(prev => {
      const i = prev.findIndex(x=> x.id === emp.id);
      if(i === -1) return [emp, ...prev];
      const copy = [...prev]; copy[i] = emp; return copy;
    });
  }

  const filtered = employees.filter(e=>{
    const q = query.toLowerCase();
    const matchesQ = e.name.toLowerCase().includes(q) || e.role.toLowerCase().includes(q);
    const matchesDept = dept === 'All' ? true : e.department === dept;
    const isOnline = (new Date(e.lastSeen).getTime() + 1000*60*15) > Date.now();
    const matchesStatus = status === 'All' ? true : (status === 'online' ? isOnline : !isOnline);
    return matchesQ && matchesDept && matchesStatus;
  });

  useEffect(()=> { renderCharts(); }, [employees]);

  function renderCharts(){
    const ctx = deptChartRef.current && deptChartRef.current.getContext('2d');
    if(ctx){
      const byDept = employees.reduce((acc,e)=> (acc[e.department]=(acc[e.department]||0)+1,acc),{});
      if(window._deptChart) window._deptChart.destroy();
      window._deptChart = new Chart(ctx,{ type:'doughnut', data:{ labels:Object.keys(byDept), datasets:[{data:Object.values(byDept)}] } });
    }
    const ctx2 = activityChartRef.current && activityChartRef.current.getContext('2d');
    if(ctx2){
      const recent = employees.reduce((acc,e)=> { const mins = (Date.now()-new Date(e.lastSeen))/60000; const k = mins<15?'<15m':(mins<60?'<60m':'>60m'); acc[k]=(acc[k]||0)+1; return acc; },{});
      if(window._actChart) window._actChart.destroy();
      window._actChart = new Chart(ctx2,{ type:'bar', data:{ labels:Object.keys(recent), datasets:[{label:'Employees', data:Object.values(recent)}] } });
    }
  }

  async function addEmployee(data){
    try{
      const res = await axios.post(`${API}/api/employees`, data);
      setEmployees(prev => [res.data, ...prev]);
      setShowAdd(false);
    }catch(err){
      console.error(err);
      alert('Error adding employee');
    }
  }

  async function pingMove(id){
    const emp = employees.find(e=> e.id === id);
    if(!emp) return;
    const dlat = (Math.random()-0.5)*0.02;
    const dlng = (Math.random()-0.5)*0.02;
    await axios.post(`${API}/api/employees/${id}/location`, { lat: emp.lat + dlat, lng: emp.lng + dlng });
  }

  async function deleteEmployee(id){
    if(!window.confirm('Delete employee?')) return;
    await axios.delete(`${API}/api/employees/${id}`);
  }

  function exportCSV(){
    const rows = [['id','name','department','role','lastSeen','rating','lat','lng']];
    employees.forEach(e=> rows.push([e.id,e.name,e.department,e.role,e.lastSeen,e.rating,e.lat,e.lng]));
    const csv = rows.map(r=> r.map(c=>`"${String(c).replace(/"/g,'""')}"`).join(',')).join('\\n');
    const blob = new Blob([csv], {type:'text/csv'}); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download='emptrack.csv'; a.click(); URL.revokeObjectURL(url);
  }

  function centerOn(emp){
    if(!mapRef.current) return;
    mapRef.current.panTo({ lat: emp.lat, lng: emp.lng });
  }

  const departments = Array.from(new Set(employees.map(e=> e.department)));

  return (
    <div className="container">
      <header className="header">
        <h1>EmpTrack Pro</h1>
        <div className="controls">
          <input placeholder="Search..." value={query} onChange={e=> setQuery(e.target.value)} />
          <select value={dept} onChange={e=> setDept(e.target.value)}>
            <option>All</option>
            {departments.map(d=> <option key={d}>{d}</option>)}
          </select>
          <select value={status} onChange={e=> setStatus(e.target.value)}>
            <option value="All">All</option><option value="online">Online</option><option value="offline">Offline</option>
          </select>
          <button onClick={()=> setView(view==='map'?'table':'map')}>{view==='map'?'Table':'Map'}</button>
          <button onClick={()=> exportCSV()}>Export</button>
          <button onClick={()=> setShowAdd(true)}>Add Employee</button>
        </div>
      </header>

      <main className="main">
        <section className="left">
          {isLoaded ? (
            <GoogleMap mapContainerStyle={{width:'100%', height:'420px'}} center={{lat:28.6139,lng:77.2090}} zoom={10} onLoad={map=> mapRef.current = map}>
              {employees.map(emp=> <Marker key={emp.id} position={{lat:emp.lat, lng:emp.lng}} onClick={()=> { setSelected(emp); centerOn(emp); }} />)}
            </GoogleMap>
          ) : <div>Loading Map (set REACT_APP_GOOGLE_MAPS_API_KEY in .env)</div>}
          <div className="charts">
            <canvas ref={deptChartRef}></canvas>
            <canvas ref={activityChartRef}></canvas>
          </div>
        </section>

        <section className="right">
          <h2>Employees</h2>
          {view==='map' ? (
            <div>
              {filtered.map(e=> (
                <div className="card" key={e.id}>
                  <div>
                    <strong>{e.name}</strong><div className="meta">{e.role} • {e.department}</div>
                    <div className="small">Last: {new Date(e.lastSeen).toLocaleString()}</div>
                  </div>
                  <div className="actions">
                    <button onClick={()=> centerOn(e)}>Center</button>
                    <button onClick={()=> pingMove(e.id)}>Ping</button>
                    <button onClick={()=> deleteEmployee(e.id)}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <table className="table">
              <thead><tr><th>Name</th><th>Dept</th><th>Role</th><th>Last</th><th>Actions</th></tr></thead>
              <tbody>
                {filtered.map(e=> <tr key={e.id}><td>{e.name}</td><td>{e.department}</td><td>{e.role}</td><td>{new Date(e.lastSeen).toLocaleString()}</td><td><button onClick={()=> centerOn(e)}>Center</button></td></tr>)}
              </tbody>
            </table>
          )}
          <div className="details">
            <h3>Selected</h3>
            {selected ? <div><strong>{selected.name}</strong><p>{selected.role} • {selected.department}</p></div> : <div>Select a marker</div>}
          </div>
        </section>
      </main>

      <footer className="footer">EmpTrack Pro • Demo</footer>

      {showAdd && <AddEmployeeModal onClose={()=> setShowAdd(false)} onAdd={addEmployee} />}
    </div>
  );
}

function AddEmployeeModal({onClose, onAdd}){
  const [name, setName] = React.useState('');
  const [department, setDepartment] = React.useState('');
  const [role, setRole] = React.useState('Staff');
  const [lat, setLat] = React.useState(28.6139);
  const [lng, setLng] = React.useState(77.2090);

  const submit = async (e) => {
    e.preventDefault();
    if(!name.trim() || !department.trim()){
      alert('Please enter name and department');
      return;
    }
    await onAdd({ name, department, role, joiningDate: new Date().toISOString().slice(0,10), performance:'Good', rating:4.0, lat, lng });
  };

  return (
    <div className="modal-backdrop">
      <div className="modal">
        <h3>Add Employee</h3>
        <form onSubmit={submit}>
          <label>Name<input value={name} onChange={e=> setName(e.target.value)} required /></label>
          <label>Department<input value={department} onChange={e=> setDepartment(e.target.value)} required /></label>
          <label>Role<input value={role} onChange={e=> setRole(e.target.value)} /></label>
          <label>Lat<input value={lat} onChange={e=> setLat(Number(e.target.value))} /></label>
          <label>Lng<input value={lng} onChange={e=> setLng(Number(e.target.value))} /></label>
          <div style={{display:'flex', gap:8, marginTop:8}}>
            <button type="submit" className="btn">Create</button>
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}
